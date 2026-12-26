// Imported by the build and publish scripts. The grid page may only run its own script, so its
// content policy names that script's checksum; this keeps the checksum current after every edit.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'index.html');
const html = readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scripts.length !== 1 || (html.match(/<script/g) || []).length !== 1) {
  console.error('app/index.html must hold exactly one plain <script>.'); process.exit(1);
}
// Browsers read every line ending as a plain newline before they check the script, so the checksum must too
// (a Windows checkout of this file has CR LF line endings).
const hash = "'sha256-" + createHash('sha256').update(scripts[0][1].replace(/\r\n?/g, '\n')).digest('base64') + "'";
const sealed = html.replace(/script-src 'sha256-[^']*'/, 'script-src ' + hash);
if (sealed === html && !html.includes('script-src ' + hash)) {
  console.error('app/index.html has no script-src checksum slot.'); process.exit(1);
}
if (sealed !== html) writeFileSync(file, sealed);
