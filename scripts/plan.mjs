// Decides what a push publishes (used by .github/workflows/release.yml; also safe to run by hand).
// Compares this code with what's already published in the repo (manifest.json, app.json):
//   page: UI_VERSION in app/index.html is newer than the published grid page
//   app:  BRIDGE in main.js is newer than the published app's level; every app build raises BRIDGE
// Neither: nothing to publish (e.g. a push that only changed other files, or an Android release).
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, fail } from './gh.mjs';

const read = f => readFileSync(join(root, f), 'utf8');
const json = f => existsSync(join(root, f)) ? JSON.parse(read(f)) : null;
const newer = (a, b) => { const x = a.split('.').map(Number), y = (b || '0.0.0').split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

const html = read('app/index.html');
const version = (/const UI_VERSION = "(\d+\.\d+\.\d+)"/.exec(html) || [])[1] || fail('No UI_VERSION in app/index.html.');
const needs = Number((/const NEEDS_BRIDGE = (\d+)/.exec(html) || [])[1]) || fail('No NEEDS_BRIDGE in app/index.html.');
const bridge = Number((/const BRIDGE = (\d+)/.exec(read('main.js')) || [])[1]) || fail('No BRIDGE in main.js.');
const page = json('manifest.json'), app = json('app.json');
const appBridge = app?.bridge ?? page?.bridge ?? 0;          // releases before automation didn't record it

const buildApp = bridge > appBridge;
const publishPage = newer(version, page?.ui);
if (buildApp && !newer(version, app?.version)) fail(`BRIDGE went up to ${bridge}, so this is an app build, but version ${version} isn't newer than the published app (${app.version}).`);
if (publishPage && !buildApp && needs > appBridge) fail(`Grid page ${version} needs app level ${needs}; the published app has ${appBridge}. Raise BRIDGE in main.js so this release builds the app too.`);

const out = { version, app: buildApp, page: publishPage };
console.log(`version ${version}: ${buildApp ? 'build and release the app' : 'no app build'}, ${publishPage ? 'publish the grid page' : 'grid page already published'}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(out).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
