'use strict';

const { app, BrowserWindow, ipcMain, dialog, clipboard, nativeImage, desktopCapturer, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1140,
    height: 760,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#14171c',
    title: 'QRForge',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function safeName(name, fallback) {
  const base = String(name || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return base || fallback;
}

function writeDataUrl(filePath, dataUrl) {
  const comma = dataUrl.indexOf(',');
  const buf = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  fs.writeFileSync(filePath, buf);
  return buf.length;
}

/* ------------------------------------------------------------------ */
/* IPC: app info                                                       */
/* ------------------------------------------------------------------ */

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  platform: process.platform
}));

ipcMain.handle('shell:open-external', (_e, url) => {
  if (/^https?:\/\//i.test(String(url))) return shell.openExternal(url);
  return false;
});

/* ------------------------------------------------------------------ */
/* IPC: save / copy                                                    */
/* ------------------------------------------------------------------ */

ipcMain.handle('qr:save-png', async (_e, { dataUrl, suggested }) => {
  const res = await dialog.showSaveDialog(win, {
    title: 'Save QR code as PNG',
    defaultPath: path.join(app.getPath('pictures'), safeName(suggested, 'qrcode') + '.png'),
    filters: [{ name: 'PNG image', extensions: ['png'] }]
  });
  if (res.canceled || !res.filePath) return { saved: false };
  const bytes = writeDataUrl(res.filePath, dataUrl);
  return { saved: true, path: res.filePath, bytes };
});

ipcMain.handle('qr:save-svg', async (_e, { svg, suggested }) => {
  const res = await dialog.showSaveDialog(win, {
    title: 'Save QR code as SVG',
    defaultPath: path.join(app.getPath('pictures'), safeName(suggested, 'qrcode') + '.svg'),
    filters: [{ name: 'SVG image', extensions: ['svg'] }]
  });
  if (res.canceled || !res.filePath) return { saved: false };
  fs.writeFileSync(res.filePath, svg, 'utf8');
  return { saved: true, path: res.filePath };
});

ipcMain.handle('qr:save-batch', async (_e, { items }) => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Choose a folder for the exported PNGs',
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { saved: false };
  const dir = res.filePaths[0];
  const written = [];
  for (const item of items) {
    const file = path.join(dir, safeName(item.name, 'qr') + '.png');
    writeDataUrl(file, item.dataUrl);
    written.push(file);
  }
  return { saved: true, dir, count: written.length, first: written[0], last: written[written.length - 1] };
});

ipcMain.handle('clipboard:write-text', (_e, { text }) => {
  clipboard.writeText(String(text || ''));
  return { ok: true };
});

ipcMain.handle('qr:copy-image', (_e, { dataUrl }) => {
  const img = nativeImage.createFromDataURL(dataUrl);
  if (img.isEmpty()) return { copied: false };
  clipboard.writeImage(img);
  return { copied: true, size: img.getSize() };
});

/* ------------------------------------------------------------------ */
/* IPC: read sources                                                   */
/* ------------------------------------------------------------------ */

ipcMain.handle('qr:open-image', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Open an image with a QR code',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'avif'] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  const file = res.filePaths[0];
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = ext === 'jpg' ? 'jpeg' : ext;
  const buf = fs.readFileSync(file);
  return { ok: true, name: path.basename(file), dataUrl: 'data:image/' + mime + ';base64,' + buf.toString('base64') };
});

ipcMain.handle('qr:read-clipboard', () => {
  const img = clipboard.readImage();
  if (!img || img.isEmpty()) return { ok: false };
  return { ok: true, name: 'clipboard', dataUrl: img.toDataURL() };
});

/* ------------------------------------------------------------------ */
/* Screen region capture                                               */
/* ------------------------------------------------------------------ */

function pickSource(sources, display) {
  const byId = sources.find((s) => String(s.display_id) === String(display.id));
  if (byId) return byId;
  const primary = sources.find((s) => s.display_id === '');
  return primary || sources[0];
}

async function captureRegion() {
  const display = screen.getPrimaryDisplay();
  const scale = display.scaleFactor || 1;
  const shotW = Math.round(display.size.width * scale);
  const shotH = Math.round(display.size.height * scale);

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: shotW, height: shotH }
  });
  const source = pickSource(sources, display);
  if (!source) return { ok: false, reason: 'no-screen' };

  const shot = source.thumbnail;
  const size = shot.getSize();
  const tmpFile = path.join(os.tmpdir(), 'qrforge-region-' + Date.now() + '.png');
  fs.writeFileSync(tmpFile, shot.toPNG());

  const overlay = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');

  const result = await new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      ipcMain.removeListener('region:done', onDone);
      ipcMain.removeListener('region:cancel', onCancel);
      if (!overlay.isDestroyed()) overlay.destroy();
      try { fs.unlinkSync(tmpFile); } catch (_) {}
      resolve(value);
    };
    const onDone = (event, rect) => {
      if (event.sender !== overlay.webContents) return;
      finish(rect);
    };
    const onCancel = (event) => {
      if (event.sender !== overlay.webContents) return;
      finish(null);
    };
    ipcMain.on('region:done', onDone);
    ipcMain.on('region:cancel', onCancel);
    overlay.on('closed', () => finish(null));
    overlay.loadFile(path.join(__dirname, 'overlay.html'), { query: { shot: tmpFile } });
    overlay.once('ready-to-show', () => {
      overlay.show();
      overlay.focus();
    });
  });

  if (!result) return { ok: false, reason: 'cancelled' };

  const x = Math.max(0, Math.round(result.x * scale));
  const y = Math.max(0, Math.round(result.y * scale));
  const w = Math.min(size.width - x, Math.round(result.width * scale));
  const h = Math.min(size.height - y, Math.round(result.height * scale));
  if (w < 8 || h < 8) return { ok: false, reason: 'too-small' };

  const cropped = shot.crop({ x, y, width: w, height: h });
  return { ok: true, name: 'screen region', dataUrl: cropped.toDataURL(), width: w, height: h };
}

ipcMain.handle('qr:capture-region', async () => {
  if (win) win.hide();
  await new Promise((r) => setTimeout(r, 220));
  let out;
  try {
    out = await captureRegion();
  } catch (err) {
    out = { ok: false, reason: 'error', message: String(err && err.message ? err.message : err) };
  }
  if (win) { win.show(); win.focus(); }
  return out;
});
