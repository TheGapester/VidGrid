# VidGrid for Android changelog

## 1.0.3
- A video that stops while playing carries on from the same spot instead of skipping to another one.
- Reading from a network share recovers by itself: a failed read reopens the file (reconnecting if needed) and tries again, and so does opening a video right after the tablet wakes up. Tiles starting together sign in to the share once.
- Clearer reasons when a video can't play, with the player's own error in the log; the log also notes each time a video pauses to buffer, and why (data late, or the tablet decoding too slowly).

## 1.0.2
- Videos on network shares load about 3× faster over Wi-Fi: VidGrid now reads several pieces ahead at once.

## 1.0.1
- Up to 6 tiles (was 9): tablets can only decode a few videos at once. If more were open, the extra tiles are closed when VidGrid starts.

## 1.0.0
- First Android version, for tablets: the desktop grid (layouts, spotlight and video rotation, shuffle without repeats, favorites, history, speed, undo close) with touch controls.
- Videos from folders on the tablet and from network shares (SMB) on your PC or NAS.
- Live streams from the PC (OBS through MediaMTX, WebRTC) in a tile.
- Tap a tile to show its controls; two taps for fullscreen; in a fullscreen tile, two taps on the left or right jump 10 seconds.
- Updates from GitHub (Settings → Updates); Android asks you to confirm each install.
