VIDGRID - DESKTOP APP
=====================

What's in this folder
---------------------
  app\index.html          the grid itself
  main.js                 the app: window, video library, converting videos, updates
  preload.js              the few things the grid page is allowed to ask the app to do
  package.json            app name, version and build settings
  build\icon.png          the app icon
  build\ffmpeg-notice.txt where FFmpeg comes from (shipped with the app)
  scripts\                build and publish helpers

FFmpeg (vendor\ffmpeg.exe, about 140 MB) isn't in the zip: it's downloaded and checked
automatically the first time you run "npm start" or "npm run dist".


ONE-TIME SETUP
--------------
1. Install Node.js (the "LTS" version) from https://nodejs.org
   Use the normal Windows installer and accept the defaults.

2. Unzip this folder somewhere permanent, e.g. Documents\vidgrid-app

3. Open the folder in File Explorer, click the address bar, type  cmd  and press Enter.
   A black command window opens in this folder.

4. Type this and press Enter (it downloads the latest Electron and build tools;
   takes a few minutes):

       npm install --save-dev electron@latest electron-builder@latest


TRY IT
------
In the same command window:

       npm start

The first time, it downloads FFmpeg (about 180 MB), then the app opens.


MAKE THE INSTALLER
------------------
In the same command window:

       npm run dist

When it finishes, open the new "dist" folder and run the "VidGrid-Setup" file.
It asks for administrator permission (it installs for all users) and adds VidGrid
to the Start menu and the desktop. Installing a newer build over an older one replaces it;
your library, favorites and settings are kept.

WHERE YOUR SETTINGS ARE
VidGrid keeps everything it saves in %APPDATA%\VidGrid: vidgrid.json (your library) and
state.json (favorites, blocked videos, tiles, history and settings), each with a .bak copy
of the previous save that's used if the file is ever damaged. Settings -> Backup saves all of
it to a file of your choice and restores it from one.

Windows may say "Windows protected your PC" because the installer isn't signed by a
publisher. Click "More info", then "Run anyway".


UPDATES
-------
Releases are automatic. VidGrid's code lives in the GitHub repo named in package.json
("updateRepo", TheGapester/VidGrid). Every push to its main branch runs the Release workflow
(.github/workflows/release.yml), which publishes what changed, on GitHub's own computers:
  - a new grid page (UI_VERSION in app\index.html went up): published as an over-the-air
    update; apps install it from Settings > Updates
  - a new app build (BRIDGE in main.js went up): GitHub builds the Windows installer, uploads it
    to the repo's Releases and apps offer "Install update"; the new grid page goes out with it
  - neither: nothing is published (the Android app's files in the same repo are never touched)
Each version needs a "## x.y.z" entry at the top of CHANGELOG.md, or the workflow stops.
Version numbers (MAJOR.MINOR.PATCH): PATCH for fixes, MINOR for new features, MAJOR for big
changes. Raise BRIDGE in main.js with every change to main.js, preload.js or the app build.

The app only accepts files from that repo that match the checksums published with them.
Nothing personal is published: your library, favorites and settings stay on your PC.

Publishing by hand (only needed if the workflow can't be used): install the GitHub CLI
(winget install GitHub.cli), sign in (gh auth login, as TheGapester), then in this folder:
  npm run publish-update     grid page only (no rebuild)
  npm run release            app build + grid page
