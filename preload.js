// The small, fixed set of things the grid page may ask the app to do.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

const info = ipcRenderer.sendSync("app-info");
const saved = ipcRenderer.sendSync("state-get");   // the grid's settings, as the app holds them now
const on = (ch, cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));

// Files and folders dropped on the window go straight to the app's library: the page learns what was
// added and which tile it was dropped on, but can't name paths itself.
let dropCb = null;
document.addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); });
document.addEventListener("drop", e => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  const paths = [...e.dataTransfer.files].map(f => webUtils.getPathForFile(f)).filter(Boolean);
  const tile = e.target.closest?.(".tile")?.dataset.id ?? null;
  ipcRenderer.invoke("lib-drop", paths).then(r => dropCb?.(r, tile));
});

contextBridge.exposeInMainWorld("vg", {
  bridge: info.bridge,
  version: info.version,
  // values: the settings when this page opened. migrate: the app has none yet (first start after 1.17.0).
  state: { values: saved.values, migrate: saved.migrate, set: (k, json) => ipcRenderer.send("state-set", saved.gen, k, json) },
  backup: () => ipcRenderer.invoke("backup-save"),
  restore: () => ipcRenderer.invoke("backup-restore"),
  lib: {
    get: () => ipcRenderer.invoke("lib-get"),
    addFolders: () => ipcRenderer.invoke("lib-add-folders"),
    addFiles: () => ipcRenderer.invoke("lib-add-files"),
    pickFolder: () => ipcRenderer.invoke("lib-pick-folder"),
    remove: p => ipcRenderer.invoke("lib-remove", p),
    list: dir => ipcRenderer.invoke("lib-list", dir),
    onChanged: cb => on("folder-changed", cb),
    onDrop: cb => { dropCb = cb; }
  },
  cached: file => ipcRenderer.invoke("cached", file),
  prepare: (file, level, silent) => ipcRenderer.invoke("prepare", file, level, silent),
  onPrepProgress: cb => on("prep-progress", cb),
  cacheInfo: () => ipcRenderer.invoke("cache-info"),
  cacheLimit: gb => ipcRenderer.invoke("cache-limit", gb),
  cacheClear: () => ipcRenderer.invoke("cache-clear"),
  background: on => ipcRenderer.invoke("background", !!on),
  onMinimized: cb => on("minimized", m => cb(!!m)),
  log: msg => ipcRenderer.send("log", String(msg)),
  logRead: () => ipcRenderer.invoke("log-read"),
  logClear: () => ipcRenderer.invoke("log-clear"),
  onLog: cb => on("log", cb),
  changelog: () => ipcRenderer.invoke("changelog"),
  updateCheck: () => ipcRenderer.invoke("update-check"),
  updateApply: () => ipcRenderer.invoke("update-apply"),
  appUpdateCheck: () => ipcRenderer.invoke("app-update-check"),
  appUpdateInstall: () => ipcRenderer.invoke("app-update-install"),
  onAppUpdateProgress: cb => on("app-update-progress", cb)
});
