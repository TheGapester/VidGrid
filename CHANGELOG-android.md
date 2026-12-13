# VidGrid for Android changelog

## 1.0.2
- Videos on network shares no longer pause to buffer: VidGrid now reads several pieces ahead at once (about 3× faster over Wi-Fi), so high-bitrate MKVs keep up.
- If a share is still too slow for a video, the log (Settings) says so.

## 1.0.1
- Up to 6 tiles (was 9): tablets can only decode a few videos at once. If more were open, the extra tiles are closed when VidGrid starts.

## 1.0.0
- First Android version, for tablets: the desktop grid (layouts, spotlight and video rotation, shuffle without repeats, favorites, history, speed, undo close) with touch controls.
- Videos from folders on the tablet and from network shares (SMB) on your PC or NAS.
- Live streams from the PC (OBS through MediaMTX, WebRTC) in a tile.
- Tap a tile to show its controls; two taps for fullscreen; in a fullscreen tile, two taps on the left or right jump 10 seconds.
- Updates from GitHub (Settings → Updates); Android asks you to confirm each install.
