# MC VTuber Studio

MC VTuber Studio is a desktop app for Windows, macOS and Linux. It drives a Minecraft skin or VRM avatar from your webcam and sends the animated scene to OBS through a local Rust relay.

## Run the app

Choose your download from the [latest release](https://github.com/Beaner67/mc-vtuber-studio-desktop/releases/latest).

| System | Download | Open the studio |
| --- | --- | --- |
| Windows x64 | `mc-vtuber-studio.exe` | Double-click the EXE. It uses the Microsoft Edge WebView2 Runtime. |
| Mac with Apple silicon | `MC-VTuber-Studio-macOS-arm64.zip` | Unzip, drag **MC VTuber Studio** into Applications, then open it. |
| Mac with Intel | `MC-VTuber-Studio-macOS-x64.zip` | Use the same installation steps as Apple silicon. |
| Ubuntu or Debian, x64 | The Linux `.deb` | Open it in your software installer, install it, then launch **MC VTuber Studio** from the applications menu. |
| Other x64 Linux desktops | The Linux `.AppImage` | Mark the file executable in its properties, then run it. The desktop must support FUSE and Chromium sandboxing. |

On a Mac, **About This Mac** shows your chip. The Mac downloads are ad-hoc signed and lack Apple notarization. If macOS asks you to approve the app, review the download source before using **System Settings → Privacy & Security → Open Anyway**. Allow camera or microphone access when you enable those features. All desktop packages start the OBS relay automatically.

On first launch, the **Avatar** tab shows the bundled Minecraft skin as **Default**. Select **Start webcam** in the dock and face the camera. Tracking downloads its software and models on demand. Press **C** while looking straight ahead to calibrate your neutral pose. For a walkthrough, open **Help → Studio tour**.

## Studio controls

- **Shortcuts.** Use **W** to start or stop the webcam, **V** to toggle its preview, **C** to calibrate and **H** to hide or show the interface. Under **Help → Keyboard shortcuts**, assign key combinations or mouse side buttons. Additional actions start unassigned.
- **Avatars.** Drop a Minecraft skin PNG or VRM model onto the viewport, or load a skin by Minecraft username in **Avatar**. The tab shows the active skin or model name. A saved upload matching the bundled skin appears as **Default**. To switch back from a different skin, choose **Avatar → Reset to default skin**.
- **Camera.** Choose **Full body**, **Half** or **Face** at the top right. With the pointer over the avatar, drag to orbit, right-drag to pan, and use the mouse wheel, two-finger scroll or pinch to zoom. **Reset view** returns to full-body framing. **Camera → Lock Camera** holds the view in place.
- In Tracking, select the webcam and microphone, adjust head movement and blinks, or edit the avatar’s 8×8 face. **Blink without webcam** enables periodic blinking for this session. Windows uses a shared WASAPI recording stream for the mouth meter. The Mac and Linux apps use Chromium audio capture.
- In Pose, configure arm and hand tracking or adjust idle movement. In Scene, use **Load video or YouTube** for a direct video background or a YouTube player beside the avatar.
- Use **File** to export or import settings. The viewport also accepts background image or video files and exported settings JSON by drag and drop.

## Use the studio with OBS

Open **View → OBS overlay** and copy the overlay link. In OBS on the same PC, add a **Browser** source and paste the link into its URL field. Keep the studio open while streaming.

The relay stores scene files under `MC VTuber Studio/relay` in your platform’s data folder. On Windows this is `%LOCALAPPDATA%`, on macOS it is `~/Library/Application Support`, and on Linux it is `$XDG_DATA_HOME` (normally `~/.local/share`). Set `DATA_DIR` to override the relay folder or `PORT` to change the default port of 8417.

## Build and verify

Use Node.js 24 and stable Rust. On Windows, run these commands in an x64 Visual Studio Developer PowerShell with the Windows SDK installed. On macOS or Linux, use a terminal.

```powershell
npm ci
npm run build
cargo build --locked --release
npm test
node --test desktop/relay-smoke.mjs
```

On Windows, Cargo produces the shareable `target/release/mc-vtuber-studio.exe`. On macOS or Linux, Cargo builds the relay with the frontend embedded. To package it with the desktop window, run `npm ci --prefix desktop/chromium` and `npm run package --prefix desktop/chromium` on the target OS. The archive or installer is written to `release/packages/`.

The [desktop build workflow](.github/workflows/desktop.yml) builds each architecture, tests the OBS relay, and launches the packaged Mac and Linux apps with simulated camera and microphone input.

The avatar requires WebGL2. The hosted Intel Mac can verify the application window, media capture and relay. Rendering and tracking on Intel require a Mac with a compatible GPU.
