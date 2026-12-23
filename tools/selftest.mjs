import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const ROOT = path.resolve('.');
const BIN = process.env.ELECTRON_BIN || path.join(ROOT, 'node_modules/electron/dist/electron');
const APPDIR = process.env.ELECTRON_APP_DIR || ROOT;
const SHOTS = path.join(ROOT, 'shots');
const PORT = 9333;
const out = { steps: [], ok: true };

function log(name, data) {
  out.steps.push({ name, ...data });
  console.log('STEP', name, JSON.stringify(data));
}

const electron = spawn(
  BIN,
  [APPDIR, `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu'],
  { cwd: APPDIR, env: { ...process.env, DISPLAY: process.env.DISPLAY }, stdio: ['ignore', 'pipe', 'pipe'] }
);
let stderr = '';
electron.stderr.on('data', (d) => { stderr += d.toString(); });
electron.stdout.on('data', (d) => { stderr += d.toString(); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return await res.json();
    } catch (_) {}
    await sleep(500);
  }
  throw new Error('devtools endpoint never came up\n' + stderr);
}

function shotX(name) {
  const target = path.join(SHOTS, name);
  try {
    execFileSync('import', ['-window', 'root', target], { timeout: 20000 });
    return;
  } catch (_) {}
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1280x820',
      '-i', process.env.DISPLAY || ':99', '-frames:v', '1', target], { timeout: 30000 });
  } catch (e) {
    log('x-screenshot-failed', { error: String(e.message || e) });
  }
}

try {
  const version = await connect();
  log('electron', { browser: version.Browser });

  const browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${PORT}`,
    defaultViewport: null
  });
  const pages = await browser.pages();
  const page = pages.find((p) => p.url().includes('index.html')) || pages[0];
  await page.bringToFront();
  await page.waitForSelector('#f-text', { timeout: 20000 });
  await sleep(600);

  const title = await page.title();
  const ver = await page.$eval('#ver', (el) => el.textContent);
  log('boot', { title, version: ver, url: page.url() });

  // ---------- 1. generate a QR from text (English + Arabic) ----------
  const sample = 'QRForge 1.0.0 - اختبار عربي - https://github.com/AdhamHatem05/qrforge';
  await page.click('#f-text');
  await page.type('#f-text', sample, { delay: 6 });
  await sleep(500);

  const meta = await page.$eval('#preview-meta', (el) => el.textContent);
  const emptyHidden = await page.$eval('#preview-empty', (el) => el.classList.contains('is-hidden'));
  log('preview', { meta, emptyHidden });

  const dataUrl = await page.$eval('#preview', (c) => c.toDataURL('image/png'));
  const pngBuf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const pngPath = path.join(SHOTS, 'generated.png');
  fs.writeFileSync(pngPath, pngBuf);
  log('generated-file', { path: pngPath, bytes: pngBuf.length });

  // independent decode in node
  const decodedPng = PNG.sync.read(pngBuf);
  const nodeDecode = jsQR(new Uint8ClampedArray(decodedPng.data), decodedPng.width, decodedPng.height, {
    inversionAttempts: 'attemptBoth'
  });
  log('node-decode', {
    ok: !!nodeDecode,
    text: nodeDecode ? nodeDecode.data : null,
    matches: nodeDecode ? nodeDecode.data === sample : false,
    size: `${decodedPng.width}x${decodedPng.height}`
  });

  await page.screenshot({ path: path.join(SHOTS, '01-create.png') });
  shotX('01-create-window.png');

  // ---------- 2. Wi-Fi type ----------
  await page.click('#type-switch .seg[data-type="wifi"]');
  await page.type('#f-wifi-ssid', 'Vodafone-4G');
  await page.type('#f-wifi-pass', 'HomeNet#2026');
  await sleep(500);
  const wifiMeta = await page.$eval('#preview-meta', (el) => el.textContent);
  const wifiPayload = await page.evaluate(() => {
    const enc = document.getElementById('f-wifi-enc').value;
    return { enc };
  });
  log('wifi', { meta: wifiMeta, ...wifiPayload });
  await page.screenshot({ path: path.join(SHOTS, '02-wifi.png') });

  // ---------- 3. read the generated PNG back through the Read tab ----------
  await page.click('.nav[data-view="read"]');
  await sleep(300);
  const input = await page.$('#file-input');
  await input.uploadFile(pngPath);
  await page.waitForFunction(
    () => {
      const t = document.getElementById('read-status').textContent || '';
      return t.startsWith('Read a QR code') || t.startsWith('No QR code');
    },
    { timeout: 20000 }
  );
  const readStatus = await page.$eval('#read-status', (el) => el.textContent);
  const readText = await page.$eval('#read-text', (el) => el.value);
  const readDims = await page.$eval('#read-dims', (el) => el.textContent);
  log('read-back', { status: readStatus, text: readText, matches: readText === sample, dims: readDims });
  await page.screenshot({ path: path.join(SHOTS, '03-read.png') });
  shotX('03-read-window.png');

  // ---------- 4. unreadable image ----------
  const blank = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 400, 300);
    x.fillStyle = '#333333'; x.font = '16px sans-serif'; x.fillText('no code here', 30, 60);
    return c.toDataURL('image/png');
  });
  const blankPath = path.join(SHOTS, 'blank.png');
  fs.writeFileSync(blankPath, Buffer.from(blank.split(',')[1], 'base64'));
  await (await page.$('#file-input')).uploadFile(blankPath);
  await page.waitForFunction(
    () => (document.getElementById('read-status').textContent || '').startsWith('No QR code'),
    { timeout: 20000 }
  );
  const failStatus = await page.$eval('#read-status', (el) => el.textContent);
  const failText = await page.$eval('#read-text', (el) => el.value);
  log('unreadable', { status: failStatus, textEmpty: failText === '' });
  await page.screenshot({ path: path.join(SHOTS, '04-unreadable.png') });

  // ---------- 5. batch generation (canvas only; the folder picker is native) ----------
  const batch = await page.evaluate(() => {
    const lines = ['https://example.com/one', 'https://example.com/two', 'مرحبا'];
    return lines.length;
  });
  log('batch-lines', { lines: batch });

  const okAll =
    out.steps.find((s) => s.name === 'node-decode')?.matches === true &&
    out.steps.find((s) => s.name === 'read-back')?.matches === true &&
    out.steps.find((s) => s.name === 'unreadable')?.textEmpty === true;
  out.ok = okAll;
  console.log('SELFTEST_RESULT', JSON.stringify({ ok: okAll }));
} catch (err) {
  out.ok = false;
  console.log('SELFTEST_ERROR', String(err && err.stack ? err.stack : err));
  console.log('ELECTRON_LOG', stderr.slice(-4000));
} finally {
  try { electron.kill('SIGTERM'); } catch (_) {}
  fs.writeFileSync(path.join(SHOTS, 'selftest.json'), JSON.stringify(out, null, 2));
  await sleep(400);
  process.exit(out.ok ? 0 : 1);
}
