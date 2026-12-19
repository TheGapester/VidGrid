// Fetches the FFmpeg build VidGrid ships (runs before npm start and npm run dist; does nothing once it's there).
// A fixed LGPL build (no GPL parts), checked against its known checksums. To move to a newer build, change
// the three constants below together.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const URL = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n9.1-7-gb19b76de55-win64-lgpl-9.1.zip';
const ZIP_SHA256 = 'b6542fbb6d391bab3c52f77210e2403b3804b90241c3099f8497d8f4ca772536';
const EXE_SHA256 = '4924d3c588793824472614caa2f081bdf59c76bcec7fd9f2943b5a70858f6722';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'vendor'), exe = join(vendor, 'ffmpeg.exe');
const fail = m => { console.error(m); process.exit(1); };
const sha256 = file => new Promise((res, rej) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});

if (existsSync(exe) && await sha256(exe) === EXE_SHA256) process.exit(0);

console.log('Downloading FFmpeg (about 180 MB, once)…');
const work = join(tmpdir(), 'vidgrid-ffmpeg');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const zip = join(work, 'ffmpeg.zip');
const r = await fetch(URL);
if (!r.ok) fail(`FFmpeg download failed (error ${r.status}).`);
writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
if (await sha256(zip) !== ZIP_SHA256) fail('The FFmpeg download did not match its checksum. Nothing was installed.');

// Windows 10 and 11 come with tar, which can unpack zip files.
const x = spawnSync('tar', ['-xf', zip, '-C', work], { stdio: 'inherit' });
if (x.status !== 0) fail('Could not unpack FFmpeg (tar failed).');
const dir = join(work, readdirSync(work).find(n => n.startsWith('ffmpeg-')) ?? fail('Unexpected FFmpeg zip layout.'));
const got = join(dir, 'bin', 'ffmpeg.exe');
if (await sha256(got) !== EXE_SHA256) fail('ffmpeg.exe did not match its checksum. Nothing was installed.');
mkdirSync(vendor, { recursive: true });
copyFileSync(join(dir, 'LICENSE.txt'), join(vendor, 'FFMPEG-LICENSE.txt'));
copyFileSync(got, exe);                                   // copy, not move: the temp folder may be on another drive
rmSync(work, { recursive: true, force: true });
console.log('FFmpeg is ready (vendor\\ffmpeg.exe).');
