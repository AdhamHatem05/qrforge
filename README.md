# QRForge

Create and read QR codes on Windows and Android. Offline, no account, no network calls.

**Download:** https://adhamhatem05.github.io/qrforge/ — Android APK, Windows build, and the web version.

![Create tab](docs/screens/create.png)

## What it does

**Create.** Text, URL, Wi-Fi (SSID, password, WPA/WEP/open, hidden network), contact card (vCard 3.0), email and phone. The preview redraws as you type and reports the real code: version, module count, pixel size, error correction and character count. Export PNG at 256, 512, 1024 or 2048 px, export SVG, or copy the image straight to the clipboard. Batch mode takes a list of lines and writes one PNG per line into a folder, named `001-slug.png`.

**Read.** Open an image, read the clipboard, or drag a box over anything on screen with Capture region. The decoded text lands in a box you can copy. If nothing can be read, the app says so and leaves the result empty instead of guessing.

![Read tab](docs/screens/read.png)

## Run from source

```bash
npm install
npm start
```

## Build the Windows package

No installer, no registry writes: a portable folder.

```bash
npm install
node build/make-icon.py            # needs Pillow, regenerates build/icon.ico
# download electron-vX-win32-x64.zip, unzip it, then:
#   put src/, package.json and the production node_modules in resources/app/
#   delete resources/default_app.asar
#   rename electron.exe to QRForge.exe
node tools/set-exe-meta.js <path>/QRForge.exe build/icon.ico 1.0.0
```

`tools/set-exe-meta.js` patches the icon group and the version strings directly with a pure-JS PE resource editor, so the build works on a machine without Wine. `tools/selftest.mjs` launches the app, generates a QR, decodes it back through the app's own reader, checks that an image with no code is reported as unreadable, and writes screenshots.

## Layout

```
src/main.js       Electron main process: windows, save dialogs, clipboard, screen capture
src/renderer.js   UI logic: payload builders, QR rendering, decoding
src/index.html    Markup
src/styles.css    Styling
src/overlay.html  Full-screen region selector used by Capture region
```

Encoding uses [qrcode](https://www.npmjs.com/package/qrcode); decoding uses [jsQR](https://www.npmjs.com/package/jsqr). Both run locally.

## Notes

- Wi-Fi codes contain the network password, so treat a Wi-Fi code like the password itself.
- Reading works on PNG, JPG, WEBP, BMP and GIF. Small or blurry codes may not read; a tighter crop usually fixes it.
- The exe is unsigned, so the first launch may show SmartScreen: More info, then Run anyway.

MIT licensed.
