// VidGrid desktop app: the window, the video library, playable copies (FFmpeg) and updates.
const { app, BrowserWindow, ipcMain, protocol, dialog, session, net, Menu, screen } = require("electron");
const path = require("path");
const fs = require("fs");
const { Readable } = require("stream");
const { createHash } = require("crypto");
const { spawn } = require("child_process");

app.setAppUserModelId("com.vidgrid.app");
// Videos reach the page only through vid://, which serves files from the library and nothing else.
protocol.registerSchemesAsPrivileged([{ scheme: "vid", privileges: { standard: true, secure: true, stream: true } }]);

/* ---------- which grid page to load ---------- */
// What this main.js + preload.js provide to the grid page. Raise it with every change to main.js,
// preload.js or the app build: the release workflow builds a new installer only when it goes up
// (scripts/plan.mjs). A downloaded page that needs more than the installed app provides is never loaded.
const BRIDGE = 6;
const BUNDLED_UI = path.join(__dirname, "app", "index.html");
const downloadedUi = () => path.join(app.getPath("userData"), "ui", "index.html");
const VERSION_RE = /^\d+\.\d+\.\d+$/;
// >0 if version a is newer than b, <0 if older, 0 if the same.
function cmpVersion(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
// The version a grid page declares, and the app level it needs.
function uiInfo(text) {
  const v = (/const UI_VERSION = "(\d+\.\d+\.\d+)"/.exec(text) || [])[1];
  const b = Number((/const NEEDS_BRIDGE = (\d+)/.exec(text) || [])[1]);
  return v && b > 0 ? { version: v, bridge: b } : null;
}
const uiInfoOf = file => { try { return uiInfo(fs.readFileSync(file, "utf8")); } catch { return null; } };
// A downloaded page if it's newer than the one installed with the app and this app can run it.
function currentUi() {
  const bundled = uiInfoOf(BUNDLED_UI), dl = uiInfoOf(downloadedUi());
  return dl && dl.bridge <= BRIDGE && (!bundled || cmpVersion(dl.version, bundled.version) > 0)
    ? { file: downloadedUi(), ...dl } : { file: BUNDLED_UI, ...bundled };
}

if (!app.requestSingleInstanceLock()) app.quit();
let win = null, bgWin = null;     // the main window, and the background-mode window while it's on
const isGrid = wc => !!wc && [win, bgWin].some(w => w && !w.isDestroyed() && w.webContents === wc);   // a window showing the grid
// Messages for the grid go to whichever window is showing it.
const send = (ch, ...a) => { for (const w of [win, bgWin]) if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); };

/* ---------- log (shown in Settings; kept in a file so it survives a restart) ---------- */
const LOG_FILE = () => path.join(app.getPath("userData"), "vidgrid.log");
const readLog = () => { try { return fs.readFileSync(LOG_FILE(), "utf8").split("\n").slice(-301).join("\n"); } catch { return ""; } };
let lastLog = { msg: "", at: 0 };
function log(msg) {
  msg = String(msg).replace(/\s+/g, " ").slice(0, 500);
  if (msg === lastLog.msg && Date.now() - lastLog.at < 5000) return;      // an error loop shouldn't flood the file
  lastLog = { msg, at: Date.now() };
  const line = `${new Date().toLocaleString("sv-SE")} ${msg}`;
  try { fs.appendFileSync(LOG_FILE(), line + "\n"); } catch {}
  send("log", line);
}
ipcMain.on("log", (_e, msg) => { if (typeof msg === "string") log("page: " + msg); });
ipcMain.handle("log-read", readLog);
ipcMain.handle("log-clear", () => { try { fs.writeFileSync(LOG_FILE(), ""); } catch {} });
app.on("render-process-gone", (_e, _wc, d) => log(`page process gone: ${d.reason} (exit ${d.exitCode})`));
app.on("child-process-gone", (_e, d) => log(`${d.type} process gone: ${d.reason} (exit ${d.exitCode})`));

/* ---------- saved files that a crash or power cut can't damage ---------- */
// The new copy is written and flushed to disk under another name, the previous copy becomes <name>.bak and the new
// one takes its place. Whenever this stops part-way, the file or its .bak is a complete copy.
function writeSafe(file, text) {
  const tmp = file + ".tmp", fd = fs.openSync(tmp, "w");
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(file)) fs.renameSync(file, file + ".bak");
  fs.renameSync(tmp, file);
}
// The file's contents, or its .bak's when the file is missing or damaged; null if neither can be read.
// A damaged file is removed, so the next save can't turn it into the .bak in place of the good copy.
function readSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  try {
    const v = JSON.parse(fs.readFileSync(file + ".bak", "utf8"));
    if (fs.existsSync(file)) { log(`${path.basename(file)} was damaged; using its backup copy`); fs.rmSync(file, { force: true }); }
    return v;
  } catch { return null; }
}

/* ---------- settings kept by the app: the library and the cache limit ---------- */
const DATA_FILE = () => path.join(app.getPath("userData"), "vidgrid.json");
const data = { folders: [], files: [], cacheGB: 20 };
const keyOf = p => process.platform === "win32" ? p.toLowerCase() : p;   // Windows paths ignore case
const paths = a => [...new Set([].concat(a ?? []).filter(p => typeof p === "string" && path.isAbsolute(p)))];
let folderKeys = new Set(), fileKeys = new Set();
function useData(d) {
  data.folders = paths(d?.folders);
  data.files = paths(d?.files);
  data.cacheGB = d?.cacheGB >= 1 && d.cacheGB <= 1000 ? d.cacheGB : 20;
  indexData();
}
function indexData() {
  folderKeys = new Set(data.folders.map(keyOf));
  fileKeys = new Set(data.files.map(keyOf));
}
function saveData() {
  indexData();
  try { writeSafe(DATA_FILE(), JSON.stringify(data, null, 2)); } catch (e) { log("couldn't save the library: " + e.message); }
}

/* ---------- the grid's own settings: favorites, blocked videos, tiles, history, layout, hotkeys ... ---------- */
// Kept by the app rather than in the page's browser storage, which Chromium empties without warning if it's ever
// damaged (e.g. VidGrid closed by force while saving). The page sends each change; they're written a second later and
// when VidGrid quits. The background picture has a file of its own: it's large and rarely changes.
const STATE_FILE = () => path.join(app.getPath("userData"), "state.json");
const IMAGE_FILE = () => path.join(app.getPath("userData"), "background.json");
const IMAGE_KEY = "vg_bgimg", KEY_RE = /^vg_[a-z0-9]{1,20}$/, MAX_VALUE = 16_000_000;   // characters (JSON)
let state = {}, stateFound = false, stateGen = 1;   // stateGen goes up on a restore: the page shown before it can't save any more
const dirty = new Set();
let stateTimer = null;
const fileOfKey = k => k === IMAGE_KEY ? IMAGE_FILE() : STATE_FILE();
function useState(s) {
  state = {};
  for (const [k, v] of Object.entries(s && typeof s === "object" ? s : {})) if (KEY_RE.test(k) && v != null) state[k] = v;
}
function loadState() {
  const s = readSafe(STATE_FILE()), img = readSafe(IMAGE_FILE());
  useState({ ...s, [IMAGE_KEY]: typeof img?.[IMAGE_KEY] === "string" ? img[IMAGE_KEY] : null });
  stateFound = s !== null;
}
function saveState() {
  clearTimeout(stateTimer); stateTimer = null;
  for (const f of dirty) {
    const keys = Object.keys(state).filter(k => (fileOfKey(k) === f));
    try { writeSafe(f, JSON.stringify(Object.fromEntries(keys.map(k => [k, state[k]])))); }
    catch (e) { log(`couldn't save ${path.basename(f)}: ${e.message}`); }
  }
  dirty.clear();
}
ipcMain.on("state-get", e => { e.returnValue = { values: state, gen: stateGen, migrate: !stateFound }; });
ipcMain.on("state-set", (e, gen, k, json) => {
  if (!isGrid(e.sender) || gen !== stateGen || typeof k !== "string" || !KEY_RE.test(k) || typeof json !== "string" || json.length > MAX_VALUE) return;
  let v;
  try { v = JSON.parse(json); } catch { return; }
  if (v === null) delete state[k]; else state[k] = v;
  stateFound = true;
  dirty.add(fileOfKey(k));
  stateTimer ??= setTimeout(saveState, 1000);
});

/* ---------- backup: the library and the grid's settings in one file the user keeps ---------- */
const BACKUP_MAX = 64_000_000;   // bytes
ipcMain.handle("backup-save", async e => {
  if (!isGrid(e.sender)) return null;
  const r = await dialog.showSaveDialog(win, { title: "Back up VidGrid",
    defaultPath: path.join(app.getPath("documents"), `VidGrid backup ${new Date().toLocaleDateString("sv-SE")}.json`),
    filters: [{ name: "VidGrid backup", extensions: ["json"] }] });
  if (r.canceled || !r.filePath) return null;
  try { fs.writeFileSync(r.filePath, JSON.stringify({ vidgrid: 1, version: app.getVersion(), saved: new Date().toISOString(), library: data, settings: state })); }
  catch (err) { return { error: err.message }; }
  log("backed up to " + r.filePath);
  return { file: path.basename(r.filePath) };
});
ipcMain.handle("backup-restore", async e => {
  if (!isGrid(e.sender)) return null;
  const r = await dialog.showOpenDialog(win, { title: "Restore a VidGrid backup", properties: ["openFile"],
    filters: [{ name: "VidGrid backup", extensions: ["json"] }] });
  const file = r.filePaths[0];
  if (r.canceled || !file) return null;
  let b;
  try {
    if (fs.statSync(file).size > BACKUP_MAX) throw new Error("that file is too large to be a VidGrid backup");
    b = JSON.parse(fs.readFileSync(file, "utf8"));
    if (b?.vidgrid !== 1 || typeof b.settings !== "object" || !b.settings) throw new Error("that file isn't a VidGrid backup");
  } catch (err) { return { error: err instanceof SyntaxError ? "that file isn't a VidGrid backup" : err.message }; }
  const when = Date.parse(b.saved) ? new Date(b.saved).toLocaleString() : "an unknown date";
  const { response } = await dialog.showMessageBox(win, { type: "warning", buttons: ["Restore", "Cancel"], defaultId: 1, cancelId: 1,
    title: "Restore backup", message: `Restore the backup from ${when}?`,
    detail: "Your library, favorites, blocked videos, tiles, history and settings are replaced with the ones in the backup." });
  if (response !== 0) return null;
  useData(b.library); saveData(); watchFolders();
  useState(b.settings); stateGen++; stateFound = true;
  dirty.add(STATE_FILE()); dirty.add(IMAGE_FILE()); saveState();
  log("restored the backup " + file);
  for (const w of BrowserWindow.getAllWindows()) if (w !== win && w !== bgWin) w.destroy();   // pop-out windows
  (bgWin ?? win).webContents.reload();
  return { ok: true };
});
const library = () => ({ folders: data.folders, files: data.files });

/* ---------- the library ---------- */
const VIDEO_EXT = new Set(["mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "asf", "flv", "f4v", "mpg", "mpeg", "m2v",
  "ts", "m2ts", "mts", "vob", "3gp", "3g2", "ogv", "divx", "xvid", "rm", "rmvb"]);
const isVideo = p => VIDEO_EXT.has(path.extname(p).slice(1).toLowerCase());
const CACHE_DIR = () => path.join(app.getPath("userData"), "cache");

// The file a vid:// address may serve: a video directly inside a library folder, a file added on
// its own, or a playable copy in the cache. Anything else on the disk is refused.
function allowedFile(p) {
  if (typeof p !== "string" || !path.isAbsolute(p)) return null;
  const f = path.resolve(p), dir = keyOf(path.dirname(f));
  if (fileKeys.has(keyOf(f)) || (folderKeys.has(dir) && isVideo(f)) || dir === keyOf(CACHE_DIR())) return f;
  return null;
}

const MIME = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", ogv: "video/ogg" };
async function serveVideo(req) {
  const file = allowedFile(decodeURIComponent(new URL(req.url).pathname.slice(1)));
  if (!file) return new Response(null, { status: 403 });
  let size;
  try { const st = await fs.promises.stat(file); if (!st.isFile()) throw 0; size = st.size; }
  catch { return new Response(null, { status: 404 }); }
  // Range requests let the player seek without reading the whole file.
  let start = 0, end = size - 1, status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); }
    else start = Math.max(0, size - +m[2]);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    status = 206;
  }
  const headers = { "Content-Type": MIME[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream",
    "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1) };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  const body = size ? Readable.toWeb(fs.createReadStream(file, { start, end })) : null;
  return new Response(body, { status, headers });
}

function addPaths(paths) {
  const added = { folders: [], files: [] };
  for (const p of paths) {
    if (typeof p !== "string" || !path.isAbsolute(p)) continue;
    const f = path.resolve(p);
    let st; try { st = fs.statSync(f); } catch { continue; }
    if (st.isDirectory()) { if (!folderKeys.has(keyOf(f))) data.folders.push(f); added.folders.push(f); }
    else if (st.isFile() && isVideo(f)) { if (!fileKeys.has(keyOf(f))) data.files.push(f); added.files.push(f); }
    indexData();
  }
  saveData(); watchFolders();
  return added;
}

// Videos directly inside a library folder (no subfolders), sorted by name.
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
async function listFolder(dir) {
  if (typeof dir !== "string" || !folderKeys.has(keyOf(path.resolve(dir)))) return null;
  try {
    const items = await fs.promises.readdir(dir, { withFileTypes: true });
    return items.filter(d => d.isFile() && isVideo(d.name)).map(d => d.name).sort(byName).map(n => path.join(dir, n));
  } catch { return null; }
}

// New or removed videos in a library folder are passed on to the grid while the app runs.
const watchers = new Map();
function watchFolders() {
  for (const [k, w] of watchers) if (!folderKeys.has(k)) { w.close(); watchers.delete(k); }
  for (const dir of data.folders) {
    const k = keyOf(dir);
    if (watchers.has(k)) continue;
    let timer = null;
    try {
      const w = fs.watch(dir, () => {
        clearTimeout(timer);
        timer = setTimeout(async () => send("folder-changed", dir, await listFolder(dir)), 1000);
      });
      w.on("error", () => { w.close(); watchers.delete(k); });
      watchers.set(k, w);
    } catch { /* missing or unreadable folder: it shows as empty */ }
  }
}

const pickFolders = async multi => (await dialog.showOpenDialog(win, {
  title: multi ? "Add folders" : "Choose a folder", properties: ["openDirectory", ...(multi ? ["multiSelections"] : [])] })).filePaths;
ipcMain.handle("lib-get", library);
ipcMain.handle("lib-add-folders", async () => { addPaths(await pickFolders(true)); return library(); });
ipcMain.handle("lib-pick-folder", async () => { const [f] = await pickFolders(false); return f ? addPaths([f]).folders[0] ?? null : null; });
ipcMain.handle("lib-add-files", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Add videos", properties: ["openFile", "multiSelections"],
    filters: [{ name: "Videos", extensions: [...VIDEO_EXT] }] });
  return { ...library(), added: addPaths(r.filePaths).files };
});
// Called by preload.js when files or folders are dropped on the window (the page itself can't name paths).
ipcMain.handle("lib-drop", (_e, paths) => ({ ...library(), added: addPaths(Array.isArray(paths) ? paths : []) }));
ipcMain.handle("lib-remove", (_e, p) => {
  const k = keyOf(String(p));
  data.folders = data.folders.filter(f => keyOf(f) !== k);
  data.files = data.files.filter(f => keyOf(f) !== k);
  saveData(); watchFolders();
  return library();
});
ipcMain.handle("lib-list", (_e, dir) => listFolder(dir));

/* ---------- playable copies of files the player can't open ---------- */
// The first time a file won't play, FFmpeg makes a copy that will: a quick lossless remux when only
// the container is the problem, otherwise H.264/AAC. Copies are kept in the cache, oldest removed first.
const FFMPEG = app.isPackaged ? path.join(process.resourcesPath, "ffmpeg", "ffmpeg.exe")
  : path.join(__dirname, "vendor", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
const COPY_VIDEO = new Set(["h264", "hevc", "vp9", "av1"]);           // codecs Chromium plays inside MP4
const COPY_AUDIO = new Set(["aac", "mp3", "opus", "flac"]);
const MAX_JOBS = 2;
const procs = new Set(), jobs = new Map(), waiting = [];
let running = 0;

// Runs FFmpeg (never through a shell). onTime gets the position it has reached, in seconds.
function ffmpeg(args, onTime) {
  return new Promise(res => {
    let err = "";
    const p = spawn(FFMPEG, ["-hide_banner", "-nostdin", ...args], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    procs.add(p);
    p.stderr.setEncoding("utf8").on("data", s => {
      err = (err + s).slice(-8000);
      const t = /time=(\d+):(\d+):([\d.]+)/.exec(s);
      if (t && onTime) onTime(+t[1] * 3600 + +t[2] * 60 + +t[3]);
    });
    p.on("error", e => { procs.delete(p); res({ code: -1, err: e.message }); });
    p.on("close", code => { procs.delete(p); res({ code, err }); });
  });
}

// What's inside a file: the first video and audio codec, picture height and length.
async function probe(file) {
  const { err } = await ffmpeg(["-i", "file:" + file]);
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
  const v = /Stream #\S+: Video: (\w+)(?![^\n]*attached pic)[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(err);
  const a = /Stream #\S+: Audio: (\w+)/.exec(err);
  return { video: v?.[1], height: v ? +v[3] : 0, audio: a?.[1], secs: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0 };
}

const rateFor = h => h <= 480 ? "2M" : h <= 720 ? "4M" : h <= 1080 ? "8M" : "16M";
// FFmpeg writes the copy to `part`; returns whether the picture was re-encoded.
async function convert(src, part, encode, info) {
  const copyV = !encode && COPY_VIDEO.has(info.video), copyA = !info.audio || (!encode && COPY_AUDIO.has(info.audio));
  const r = await ffmpeg(["-y", "-i", "file:" + src, "-map", "0:V:0", "-map", "0:a:0?", "-sn", "-dn",
    ...(copyV ? ["-c:v", "copy", ...(info.video === "hevc" ? ["-tag:v", "hvc1"] : [])]
              : ["-c:v", "libopenh264", "-rc_mode", "bitrate", "-b:v", rateFor(info.height), "-pix_fmt", "yuv420p",
                 "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]),
    ...(copyA ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "192k", "-ac", "2"]),
    "-movflags", "+faststart", "-f", "mp4", "file:" + part],
    t => info.secs && send("prep-progress", src, Math.min(99, Math.floor(t * 100 / info.secs))));
  if (r.code === 0) return { encoded: !copyV };
  fs.rmSync(part, { force: true });
  if (!encode) return convert(src, part, true, info);                 // copying failed: re-encode instead
  throw new Error((r.err.trim().split("\n").pop() || "FFmpeg failed").slice(0, 200));
}

// The playable copy of a library file, if one was made before (re-encoded preferred), or null.
const inCache = f => keyOf(path.dirname(f)) === keyOf(CACHE_DIR());
async function copyOf(src, kinds = ["e", "r"]) {
  const file = allowedFile(src);
  if (!file || inCache(file)) throw new Error("this video isn't in the library");
  const st = await fs.promises.stat(file).catch(() => null);
  if (!st?.isFile()) throw new Error("the file is missing");
  const key = createHash("sha1").update(`${keyOf(file)}|${st.size}|${st.mtimeMs}`).digest("hex");
  const copy = kind => path.join(CACHE_DIR(), `${key}-${kind}.mp4`);
  const kind = kinds.find(k => fs.existsSync(copy(k)));
  return { file, key, copy, found: kind && { file: copy(kind), encoded: kind === "e" } };
}

// level 1: make it play (a remux when possible); level 2: the remuxed copy didn't play either, so re-encode.
// silent: the picture plays but no sound comes out (e.g. AC3 or DTS audio); unless the file really has no
// sound, the copy gets AAC sound. Copies are named <key>-r.mp4 (remuxed) or <key>-e.mp4 (re-encoded).
async function prepare(src, level, silent) {
  const { file, key, copy, found } = await copyOf(src, level === 2 ? ["e"] : ["e", "r"]);
  if (found) { const now = new Date(); fs.utimesSync(found.file, now, now); return found; }
  const jobKey = key + level + (silent ? "s" : "");
  if (jobs.has(jobKey)) return jobs.get(jobKey);
  const job = (async () => {
    if (running >= MAX_JOBS) await new Promise(r => waiting.push(r));
    running++;
    try {
      fs.mkdirSync(CACHE_DIR(), { recursive: true });
      const info = await probe(file);
      if (!info.video) throw new Error("no video found in the file");
      if (silent && !info.audio) return { keep: true };            // nothing to fix: it has no sound
      log(`preparing ${path.basename(file)} (${info.video}/${info.audio || "no audio"})`);
      const part = path.join(CACHE_DIR(), `${key}-${level}.part`);
      const r = await convert(file, part, level === 2 || !COPY_VIDEO.has(info.video), info);
      const out = copy(r.encoded ? "e" : "r");
      fs.renameSync(part, out);
      log(`ready: ${path.basename(file)} (${r.encoded ? "re-encoded" : "remuxed"})`);
      pruneCache();
      return { file: out, encoded: r.encoded };
    } finally { running--; jobs.delete(jobKey); waiting.shift()?.(); }
  })();
  jobs.set(jobKey, job);
  return job;
}
// For previews: an existing copy only (null if there is none); never starts a conversion.
ipcMain.handle("cached", async (_e, src) => { try { return (await copyOf(src)).found?.file ?? null; } catch { return null; } });
ipcMain.handle("prepare", async (_e, src, level, silent) => {
  try { return await prepare(src, level === 2 ? 2 : 1, !!silent); }
  catch (e) { log(`can't play ${path.basename(String(src))}: ${e.message}`); return { error: e.message }; }
});

function cacheFiles() {
  try {
    return fs.readdirSync(CACHE_DIR()).filter(n => n.endsWith(".mp4")).map(n => {
      const f = path.join(CACHE_DIR(), n), st = fs.statSync(f);
      return { f, size: st.size, at: st.mtimeMs };
    });
  } catch { return []; }
}
// Removes the least recently used copies until the cache is under its limit. Copies in use are skipped.
function pruneCache() {
  const list = cacheFiles().sort((a, b) => a.at - b.at);
  let total = list.reduce((s, x) => s + x.size, 0);
  for (const x of list) {
    if (total <= data.cacheGB * 1e9) break;
    try { fs.rmSync(x.f); total -= x.size; } catch {}
  }
}
const cacheInfo = () => ({ bytes: cacheFiles().reduce((s, x) => s + x.size, 0), limitGB: data.cacheGB });
ipcMain.handle("cache-info", cacheInfo);
ipcMain.handle("cache-limit", (_e, gb) => { if (gb >= 1 && gb <= 1000) { data.cacheGB = Math.round(gb); saveData(); pruneCache(); } return cacheInfo(); });
ipcMain.handle("cache-clear", () => { for (const x of cacheFiles()) try { fs.rmSync(x.f); } catch {} return cacheInfo(); });

/* ---------- window ---------- */
const stateFile = () => path.join(app.getPath("userData"), "window.json");
function loadBounds() {
  try { return JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { return { width: 1400, height: 850 }; }
}
function saveBounds() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}

function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width || 1400, height: b.height || 850, minWidth: 700, minHeight: 450,
    backgroundColor: "#0b0b0d", title: "VidGrid", icon: path.join(__dirname, "build", "icon.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  if (b.maximized) win.maximize();
  win.loadFile(currentUi().file);
  // The only windows the grid may open: blank pop-out windows for single tiles (the grid moves the tile into it).
  win.webContents.setWindowOpenHandler(({ url, frameName }) => url === "about:blank" && /^vg-pop-[a-z0-9]{1,16}$/.test(frameName)
    ? { action: "allow", overrideBrowserWindowOptions: { width: 960, height: 580, minWidth: 320, minHeight: 200, backgroundColor: "#000000",
        title: "VidGrid", icon: path.join(__dirname, "build", "icon.png"), autoHideMenuBar: true } }
    : { action: "deny" });
  win.webContents.on("did-create-window", child => {
    child.setMenu(null);
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    child.webContents.on("will-navigate", e => e.preventDefault());    // e.g. a file dropped on it
  });
  win.webContents.on("will-navigate", e => e.preventDefault());         // the grid never navigates away

  // Right-click menu for text boxes and selected text (Electron has none of its own).
  win.webContents.on("context-menu", (_e, p) => {
    const items = p.isEditable
      ? [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" }, { role: "selectAll" }]
      : p.selectionText.trim() ? [{ role: "copy" }] : [];
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  // F12 or Ctrl+Shift+I: the inspector (for troubleshooting).
  win.webContents.on("before-input-event", (e, i) => {
    if (i.type === "keyDown" && (i.key === "F12" || (i.control && i.shift && i.key.toLowerCase() === "i"))) {
      win.webContents.toggleDevTools(); e.preventDefault();
    }
  });
  win.on("unresponsive", () => log("the window stopped responding"));
  win.on("responsive", () => log("the window is responding again"));
  for (const ev of ["resize", "move", "maximize", "unmaximize"]) win.on(ev, saveBounds);
  win.on("close", saveBounds);
  // Pop-out windows can't work without the grid, so they close with it.
  win.on("closed", () => { for (const w of BrowserWindow.getAllWindows()) w.destroy(); });
  // The grid pauses the videos while the window is minimized (the real state is sent on every change).
  reportMinimized(win);
}

// The grid pauses its videos while its window is minimized (the real state is sent on every change).
function reportMinimized(w) {
  for (const ev of ["minimize", "restore", "show", "focus", "maximize", "unmaximize"])
    w.on(ev, () => w.webContents.send("minimized", w.isMinimized()));
}

/* ---------- background mode ---------- */
// The grid moves into a frameless window that fills the screen VidGrid is on (above the taskbar), behind other
// windows. Clicking it (or its taskbar button) brings it to the front like any window, still in background mode.
// Its "Back to normal" button (or starting VidGrid again) closes it, and the main window reopens the grid where
// it left off. Only one page runs the grid at a time, so the main window shows nothing while it's hidden.
ipcMain.handle("background", (e, on) => {
  if (!on) { if (bgWin && e.sender === bgWin.webContents) bgWin.close(); return; }
  if (e.sender !== win.webContents || bgWin) return;
  const { workArea } = screen.getDisplayMatching(win.getBounds());
  bgWin = new BrowserWindow({
    ...workArea, frame: false, resizable: false, movable: false, maximizable: false, fullscreenable: false, show: false,
    icon: path.join(__dirname, "build", "icon.png"), backgroundColor: "#000000",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  bgWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  bgWin.webContents.on("will-navigate", ev => ev.preventDefault());
  reportMinimized(bgWin);
  bgWin.once("ready-to-show", () => bgWin.showInactive());
  bgWin.on("closed", () => {
    bgWin = null;
    if (win.isDestroyed()) return;
    win.loadFile(currentUi().file);
    win.show(); win.focus();
    log("background mode off");
  });
  bgWin.loadFile(currentUi().file, { search: "bg" });
  win.hide();
  win.loadURL("about:blank");
  log("background mode on");
});

/* ---------- updates (from the public GitHub repo named in package.json) ---------- */
// The repo holds two small files, written by the publish scripts:
//   manifest.json { ui, bridge, sha256, commit }  the latest grid page (ui.html at that commit)
//   app.json      { version, url, sha256, size }   the latest app build (installer in the repo's Releases)
// Nothing else is accepted: only this repo, only files matching their published checksum.
const UPDATE_REPO = require("./package.json").updateRepo;
if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(UPDATE_REPO || "")) throw new Error("package.json needs a valid updateRepo (<user>/<repo>)");
const RAW = `https://raw.githubusercontent.com/${UPDATE_REPO}/`;
const RELEASES = `https://github.com/${UPDATE_REPO}/releases/download/`;
const RELEASE_FILE_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.exe$/;   // <tag>/<file>.exe
const MAX_INSTALLER = 600_000_000;

async function getText(url, maxBytes) {
  const r = await net.fetch(url + "?t=" + Date.now(), { cache: "no-store" });   // skip GitHub's cache
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub answered with error ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("the download is unexpectedly large");
  return buf.toString("utf8");
}
async function getInfo(name) {
  const text = await getText(RAW + "HEAD/" + name, 10_000);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { throw new Error("the update info is malformed"); }
}
async function readManifest() {
  const m = await getInfo("manifest.json");
  if (m && !(VERSION_RE.test(m.ui || "") && Number.isInteger(m.bridge) && /^[0-9a-f]{64}$/.test(m.sha256 || "")
             && /^[0-9a-f]{40}$/.test(m.commit || ""))) throw new Error("the update info is malformed");
  return m;
}
async function readAppInfo() {
  const a = await getInfo("app.json");
  if (a && !(VERSION_RE.test(a.version || "") && /^[0-9a-f]{64}$/.test(a.sha256 || "") && a.size > 0 && a.size <= MAX_INSTALLER
             && typeof a.url === "string" && a.url.startsWith(RELEASES) && RELEASE_FILE_RE.test(a.url.slice(RELEASES.length))))
    throw new Error("the app update info is malformed");
  return a;
}
const asResult = fn => async () => { try { return await fn(); } catch (e) { log("GitHub: " + e.message); return { error: e.message }; } };

ipcMain.handle("update-check", asResult(async () => {
  const m = await readManifest(), cur = currentUi();
  return { current: cur.version, latest: m?.ui ?? null, newer: !!m && cmpVersion(m.ui, cur.version) > 0, compatible: !!m && m.bridge <= BRIDGE };
}));
ipcMain.handle("changelog", asResult(async () => ({ text: (await getText(RAW + "HEAD/CHANGELOG.md", 100_000)) ?? "" })));
ipcMain.handle("update-apply", asResult(async () => {
  const m = await readManifest();
  if (!m || cmpVersion(m.ui, currentUi().version) <= 0) throw new Error("you already have the latest version");
  if (m.bridge > BRIDGE) throw new Error("this update needs a newer app build; install the app update first");
  const html = await getText(RAW + m.commit + "/ui.html", 5_000_000);
  if (html === null || createHash("sha256").update(html, "utf8").digest("hex") !== m.sha256) throw new Error("the download didn't match its checksum");
  const info = uiInfo(html);
  if (!info || info.version !== m.ui || info.bridge !== m.bridge) throw new Error("the downloaded page doesn't match its update info");
  const file = downloadedUi(), tmp = file + ".tmp";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, html, "utf8");
  fs.renameSync(tmp, file);                                          // swap in one step
  setImmediate(() => win && !win.isDestroyed() && win.loadFile(currentUi().file));
  return { version: m.ui };
}));
ipcMain.handle("app-update-check", asResult(async () => {
  const a = await readAppInfo();
  return { current: app.getVersion(), latest: a?.version ?? null, newer: !!a && cmpVersion(a.version, app.getVersion()) > 0 };
}));

// Downloads the installer (checking size and checksum as it arrives), then runs it silently with
// admin rights (Windows asks once). The installer closes this app, updates it and reopens it.
let installing = false;
ipcMain.handle("app-update-install", asResult(async () => {
  if (installing) throw new Error("an app update is already downloading");
  installing = true;
  const dir = path.join(app.getPath("temp"), "vidgrid-update");
  try {
    const a = await readAppInfo();
    if (!a || cmpVersion(a.version, app.getVersion()) <= 0) throw new Error("there's no newer app version");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `VidGrid-Setup-${a.version}.exe`);
    const r = await net.fetch(a.url, { cache: "no-store" });
    if (!r.ok) throw new Error(`the download failed (error ${r.status})`);
    const hash = createHash("sha256"), out = fs.createWriteStream(file);
    let got = 0, shown = -1;
    try {
      for await (const chunk of r.body) {
        got += chunk.length;
        if (got > a.size) throw new Error("the download is larger than expected");
        hash.update(chunk);
        if (!out.write(chunk)) await new Promise(res => out.once("drain", res));
        const pct = Math.floor(got * 100 / a.size);
        if (pct !== shown) { shown = pct; send("app-update-progress", pct); }
      }
    } finally { await new Promise(res => out.end(res)); }
    if (got !== a.size || hash.digest("hex") !== a.sha256) throw new Error("the download didn't match its checksum");
    const quoted = s => "'" + s.replace(/'/g, "''") + "'";             // PowerShell string
    const code = await new Promise(res => {
      const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        `Start-Process -FilePath ${quoted(file)} -ArgumentList '/S','--force-run' -Verb RunAs`], { windowsHide: true });
      p.on("exit", res);
      p.on("error", () => res(-1));
    });
    if (code !== 0) throw new Error("Windows didn't start the installer (was the admin prompt declined?)");
    setTimeout(() => app.quit(), 500);                                 // the installer takes over from here
    return { version: a.version };
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  } finally { installing = false; }
}));

ipcMain.on("app-info", e => { e.returnValue = { bridge: BRIDGE, version: app.getVersion() }; });

/* ---------- start ---------- */
app.on("second-instance", () => {
  if (bgWin) return bgWin.close();                                    // back from background mode
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  try { if (fs.statSync(LOG_FILE()).size > 256_000) fs.writeFileSync(LOG_FILE(), readLog()); } catch {}   // keep the log small
  log(`VidGrid ${app.getVersion()} started (Electron ${process.versions.electron}, Chromium ${process.versions.chrome})`);
  useData(readSafe(DATA_FILE()));
  loadState();
  for (const n of fs.existsSync(CACHE_DIR()) ? fs.readdirSync(CACHE_DIR()) : []) if (n.endsWith(".part")) fs.rmSync(path.join(CACHE_DIR(), n), { force: true });
  watchFolders();
  protocol.handle("vid", serveVideo);
  // The grid may use fullscreen and cameras (picture only, for live tiles such as OBS Virtual Camera), and only
  // from VidGrid's own windows. Never the microphone, location, notifications or anything else.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(perm === "fullscreen" ||
    (perm === "media" && isGrid(wc) && d.mediaTypes?.length > 0 && d.mediaTypes.every(t => t === "video"))));
  session.defaultSession.setPermissionCheckHandler((wc, perm, _origin, d) => perm === "fullscreen" ||
    (perm === "media" && d?.mediaType === "video" && isGrid(wc)));
  createWindow();
});

app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { saveState(); for (const p of procs) p.kill(); });
