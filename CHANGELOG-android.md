# VidGrid for Android changelog

## 1.1.3
- A live stream address ending in /whip (MediaMTX's address for sending, which OBS uses) is changed to /whep, the one for watching. With /whip the tablet was taken for a second sender and the stream never started.

## 1.1.2
- Live streams from the PC (OBS through MediaMTX) connect: VidGrid can now see the tablet's network, which the stream needs to find its way back from the PC.
- When a stream can't connect, the log says how far it got.

## 1.1.1
- A tile with nothing to show yet (such as a live stream waiting for OBS) is plain black instead of a gray screen with a play button.

## 1.1.0
- Videos now play in Android's own video player, which reads the file itself as VLC does, instead of the web player, which stalled on MKVs from a network share. More formats and sound tracks play too.
- Fullscreen (a tile or the whole grid) is handled by VidGrid itself.
- If a video's sound format isn't supported on the tablet, it plays without sound and the log says so; when a video pauses to load, the log says how much was loaded ahead.

## 1.0.3
- A video that stops while playing carries on from the same spot instead of skipping to another one.
- Reading from a network share recovers by itself: a failed read reopens the file (reconnecting if needed) and tries again, and so does opening a video right after the tablet wakes up. Tiles starting together sign in to the share once.
- Clearer reasons when a video can't play, with the player's own error in the log.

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
