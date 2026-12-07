# MC VTuber Studio

MC VTuber Studio is a Windows x64 desktop app that drives a Minecraft skin or VRM avatar from a webcam. It uses Three.js for rendering, MediaPipe for tracking and a Rust relay to share the scene with OBS.

## Run the app

[Download MC VTuber Studio for Windows x64](https://github.com/Beaner67/mc-vtuber-studio-desktop/releases/latest/download/mc-vtuber-studio.exe)

Double-click `mc-vtuber-studio.exe` on a Windows x64 PC with the Microsoft Edge WebView2 Runtime. To share the studio, send that single EXE. It starts the local OBS relay automatically. The current release shows **v0.1.0** beside the window controls.

On first launch, the **Avatar** tab shows the bundled Minecraft skin as **Default**. Select **Start webcam** in the dock and face the camera. Tracking downloads its software and models on demand. Press **C** while looking straight ahead to calibrate your neutral pose. For a walkthrough, open **Help → Studio tour**.

## Studio controls

- **Shortcuts.** Use **W** to start or stop the webcam, **V** to toggle its preview, **C** to calibrate and **H** to hide or show the interface. Under **Help → Keyboard shortcuts**, assign key combinations or mouse side buttons. Additional actions start unassigned.
- **Avatars.** Drop a Minecraft skin PNG or VRM model onto the viewport, or load a skin by Minecraft username in **Avatar**. The tab shows the active skin or model name. A saved upload matching the bundled skin appears as **Default**. To switch back from a different skin, choose **Avatar → Reset to default skin**.
- **Camera.** Choose **Full body**, **Half** or **Face** at the top right. With the pointer over the avatar, drag to orbit, right-drag to pan, and use the mouse wheel, two-finger scroll or pinch to zoom. **Reset view** returns to full-body framing. **Camera → Lock Camera** holds the view in place.
- In Tracking, select the webcam and microphone, adjust head movement and blinks, or edit the avatar’s 8×8 face. **Blink without webcam** enables periodic blinking for this session. The desktop microphone uses a shared WASAPI recording stream for the mouth meter.
- In Pose, configure arm and hand tracking or adjust idle movement. In Scene, use **Load video or YouTube** for a direct video background or a YouTube player beside the avatar.
- Use **File** to export or import settings. The viewport also accepts background image or video files and exported settings JSON by drag and drop.

## Use the studio with OBS

Open **View → OBS overlay** and copy the overlay link. In OBS on the same PC, add a **Browser** source and paste the link into its URL field. Keep the studio open while streaming.

The relay stores scene files in `%LOCALAPPDATA%\MC VTuber Studio\relay`. Set `DATA_DIR` to use a different directory. The default port is 8417 and can be changed with `PORT`. The executable also accepts `--relay` to run the local OBS relay without opening the studio window.

## Build and verify

Use Node.js 22.12 or later, Rust’s stable Windows x64 MSVC toolchain, Visual C++ Build Tools and the Windows SDK. From a Developer PowerShell with the x64 tools available, run these commands.

```powershell
npm ci
npm run build
cargo +stable-x86_64-pc-windows-msvc build --locked --release
npm test
node --test desktop/relay-smoke.mjs
```

Cargo embeds the frontend, Windows icon and WebView2 loader in `target\release\mc-vtuber-studio.exe`. Copy that file to the release folder to update the shareable build. Set `STUDIO_EXE` to test a different copy with the relay smoke test.
