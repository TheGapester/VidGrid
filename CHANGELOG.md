# VidGrid changelog

## 1.17.1
- Fixes the 1.17.0 installer, where the grid didn't start and no button worked. The app was built with Windows line endings, which made the page's security check reject its own script.

## 1.17.0
- Favorites, blocked videos, tiles, history and settings are now saved by VidGrid in its own file instead of the browser storage inside the app, which could be emptied without warning if it was ever damaged (for example, when VidGrid was closed by force while saving). Your current ones move over by themselves on the first start.
- Every saved file (these and your library) is written safely: a crash or power cut can't leave it half-written, and the previous copy is kept and used if the file is ever damaged or missing.
- Settings → Backup: Back up… saves your library, favorites, blocked videos, tiles, history and settings to a file; Restore… puts them back from one.

## 1.16.0
- Up to 12 videos at once (Videos: 10, 11 and 12).
- Grid's Columns setting has a 4 option, for 4 × 3 with 12 videos.

## 1.15.1
- A tile playing your favorites keeps the 📁 button (no ♥), so it isn't confused with the tile's ♥ favorite button. Hover over 📁 to see "Playing your favorites".

## 1.15.0
- Play your favorites like a folder: pick ♥ Favorites at the top of a tile's 📁 menu (the tile's button then shows ♥). 🔀 plays them in random order, A-Z in the order you added them, and an empty Favorites tile starts as soon as you add a favorite.
- The 🔀 button is back to two choices, 🔀 and A-Z. Tiles that were set to ♥🔀 now use the ♥ Favorites source, with shuffle.

## 1.14.0
- Block a video: 🚫 on a tile stops that video from ever playing again. The tile moves on to the next video, shuffle, ⏭, "move on" and rotation skip it, and it disappears from the library and favorites. A notice offers Undo right away; later, unblock it under Settings → Blocked videos. The file itself isn't touched.

## 1.13.0
- When the mouse rests over a tile for 5 seconds, that tile hides its bar, controls and the mouse pointer. Moving the mouse brings them back. (In the normal grid the bar's strip stays so the videos don't change size; in fullscreen the bar disappears completely.)

## 1.12.0
- Hovering a tile's seek bar shows a small picture of the video at that point, with its time.

## 1.11.0
- One hotkey for sound: "Mute / unmute all" mutes every tile if any has sound, and unmutes them all if none do (the separate "Unmute all" hotkey is gone; both buttons stay in the side panel).
- The Background mode hotkey turns background mode on and off. To turn it off, click the videos first (so VidGrid has the keyboard), then press it.

## 1.10.1
- History in Settings is now a section you open and close (closed at first; it remembers), at the very bottom of the Settings window.

## 1.10.0
- Background mode: clicking the videos now brings them to the front (still videos only), and clicking another window puts them behind again. The taskbar button does the same. To get the normal window back, move the mouse over the videos and click "Back to normal" in the top right corner (or start VidGrid again).
- History moved from the side panel into Settings.
- Needs the new app build.

## 1.9.0
- Live cameras in a tile, such as OBS Virtual Camera: open a tile's 📁 menu and pick the camera under 📷. The tile shows the live picture (no sound, nothing to seek or skip), and video rotation leaves it alone. In OBS, choose what the virtual camera shows (Program, Preview in Studio Mode, or one scene) with the ⚙ next to Start Virtual Camera. Pick a folder, "Stop the camera", or click a video in the library to go back to videos.
- VidGrid may use cameras for the picture only, never the microphone, and only from its own windows.
- Needs the new app build.

## 1.8.0
- Background mode (🖼 under Layout, or a hotkey): the videos fill the screen VidGrid is on, edge to edge, behind your other windows, which you can use as normal (clicks pass through the videos). Sound, rotation and everything else keep going. Click VidGrid on the taskbar to come back to the normal window, where everything carries on where it was.
- Needs the new app build.

## 1.7.0
- When a single tile is fullscreen (in the main window or a pop-out window), ← and → jump back and forward 5 seconds.

## 1.6.1
- Hovering a video in the side panel no longer shows a tooltip with its file location (it covered the preview).

## 1.6.0
- No repeats: with 🔀 or ♥🔀, a tile plays every video in its folder (or every favorite) once before any comes round again, and never the same one twice in a row. Video rotation follows the same rule.
- Playback speed for each tile, from 0.5× to 2×, in the tile's controls. It's remembered.
- Hover over a video in the library, favorites or history to see a muted preview. Formats that need converting show their converted copy if they've been played before (hovering never starts a conversion).
- ⧉ on a tile opens it in its own window (for example on a second screen), with all its controls and hotkeys. Close that window, or press ⧈, to put it back in the grid where it left off. Spotlight rotation leaves popped-out tiles alone.
- Undo close: closing a tile (✕, or fewer tiles) shows an Undo notice, and Ctrl+Z also brings the tiles back with their video, position and settings.
- Needs the new app build (the pop-out windows are a change to the app itself).

## 1.5.1
- Duo spotlight rotation never moves a big tile into the other big spot: the new big tiles always come from the small ones. (Before, with pins or only three tiles, the two big tiles could swap or one could take the other's place.) With just one small tile free, the two big spots take turns giving way to it.

## 1.5.0
- Spotlight rotation in Duo spotlight now moves both big tiles at once, to the next two tiles (1+2, then 3+4, then 5+6…). A pinned big tile stays where it is while the other one moves on.

## 1.4.0
- The 🔀 button on each tile now has three choices: A-Z (next video by name in the tile's folder), 🔀 (random video from its folder) and ♥🔀 (random favorite from any folder). With ♥🔀, ⏭, "move on" and video rotation all pick from your favorites, even on a tile without a folder.

## 1.3.0
- Spotlight rotation, as in Cam Grid: under Rotate, move the spotlight, the sound, or both to the next tile every N seconds. Pinned tiles are skipped, and picking a tile yourself (★, clicking a small tile, dragging, or a tile's sound button for sound rotation) stops it.

## 1.2.0
- Turning sound on for one tile no longer mutes the others, so several tiles can play sound at once. ("One tile with sound at a time" is still in Settings → Sound, now off by default.)
- "Mute all" and a new "Unmute all" are in the side panel under Layout, and both can have a hotkey.

## 1.1.1
- Clicking a video no longer pauses it (it just selects the tile). Use ⏸ in the tile's controls, or Play / pause for all tiles.

## 1.1.0
- Two more layouts, as in Cam Grid: Duo spotlight (two big tiles side by side, the rest in a strip) and Mosaic (one featured tile over a 2×2 block, the rest around it).

## 1.0.0
- First release: up to 9 local videos at once in a grid or spotlight layout.
- Each tile has its own folder, sound and volume, seek bar, previous / next, shuffle, loop or move on, pin, favorite, fit / fill and fullscreen.
- Library of folders and single videos (add with buttons, drop on the window or on a tile, click to play); new videos in a folder show up by themselves.
- Rotation swaps unpinned tiles to another video on a timer, from their folder or from favorites only.
- History of what played where and for how long; the grid, videos and positions come back when the app reopens.
- Videos the player can't open (AVI, WMV, FLV, older codecs and others) are converted once with the built-in FFmpeg and kept for next time.
- Background color or picture, hotkeys, pause while minimized, log, and self-updates from GitHub.
