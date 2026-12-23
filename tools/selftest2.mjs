import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('.');
const SHOTS = path.join(ROOT, 'shots');
const PORT = 9344;
const BIN = process.env.ELECTRON_BIN || path.join(ROOT, 'node_modules/electron/dist/electron');
const APPDIR = process.env.ELECTRON_APP_DIR || ROOT;
const PNG = path.join(SHOTS, 'generated.png');
const SAMPLE = 'QRForge 1.0.0 - اختبار عربي - https://github.com/AdhamHatem05/qrforge';

const electron = spawn(BIN, [APPDIR, `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu'], {
  cwd: APPDIR, env: process.env, stdio: ['ignore', 'pipe', 'pipe']
});
let logtext = '';
electron.stdout.on('data', (d) => (logtext += d));
electron.stderr.on('data', (d) => (logtext += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = {};

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return r.json();
    } catch (_) {}
    await sleep(500);
  }
  throw new Error('no devtools\n' + logtext);
}

try {
  await connect();
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
  const pages = await browser.pages();
  const page = pages.find((p) => p.url().includes('index.html'));
  await page.waitForSelector('#f-text', { timeout: 20000 });
  await sleep(500);

  // regenerate the sample QR so the screen shows a code
  await page.click('#f-text');
  await page.evaluate(() => { document.getElementById('f-text').value = ''; });
  await page.type('#f-text', SAMPLE, { delay: 4 });
  await sleep(500);

  // ---------- A. clipboard (through the real button) ----------
  await page.click('.nav[data-view="read"]');
  await sleep(300);
  const xclip = spawn('xclip', ['-selection', 'clipboard', '-t', 'image/png', '-i', PNG, '-loops', '0'], { stdio: 'ignore', detached: true });
  xclip.on('error', () => {});
  await sleep(1500);
  await page.click('#btn-paste');
  try {
    await page.waitForFunction(
      () => (document.getElementById('read-status').textContent || '').length > 0,
      { timeout: 12000 }
    );
  } catch (_) { console.log('CLIPBOARD_STATUS_EMPTY'); }
  await sleep(1500);
  const clip = await page.evaluate(() => ({
    text: document.getElementById('read-text').value,
    status: document.getElementById('read-status').textContent
  }));
  results.clipboard = { ...clip, matches: clip.text === SAMPLE };
  console.log('CLIPBOARD', JSON.stringify(results.clipboard));
  await page.screenshot({ path: path.join(SHOTS, '05-clipboard.png') });

  // a second window showing the QR, so the screen actually has a code on it
  const chrome = spawn('google-chrome', ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--user-data-dir=/tmp/chrome-qrview', '--no-first-run', '--app=file:///tmp/qrview.html',
    '--window-position=0,0', '--window-size=760,780'], { stdio: 'ignore', detached: true });
  chrome.on('error', () => {});
  await sleep(6000);

  // ---------- B. screen region capture (through the real button) ----------
  await page.evaluate(() => {
    document.getElementById('read-text').value = '';
    document.getElementById('read-status').textContent = '';
  });
  await page.click('#btn-region');
  await sleep(2500);

  const all = await browser.pages();
  const overlay = all.find((p) => p.url().includes('overlay.html'));
  if (!overlay) throw new Error('overlay window did not open; pages=' + all.map((p) => p.url()).join(','));
  await overlay.bringToFront();
  await sleep(500);
  await overlay.mouse.move(600, 50);
  await overlay.mouse.down();
  await overlay.mouse.move(1250, 520, { steps: 12 });
  await sleep(250);
  await overlay.mouse.up();
  await sleep(3000);

  await page.bringToFront();
  await sleep(300);
  const region = await page.evaluate(() => ({
    text: document.getElementById('read-text').value,
    status: document.getElementById('read-status').textContent,
    source: document.getElementById('read-source').textContent,
    dims: document.getElementById('read-dims').textContent
  }));
  results.region = { ...region, matches: region.text === SAMPLE };
  console.log('REGION', JSON.stringify(results.region));
  await page.screenshot({ path: path.join(SHOTS, '06-region.png') });

  const ok = results.clipboard.matches === true && results.region && results.region.matches === true;
  console.log('SELFTEST2_RESULT', JSON.stringify({ ok }));
  fs.writeFileSync(path.join(SHOTS, 'selftest2.json'), JSON.stringify(results, null, 2));
} catch (err) {
  console.log('SELFTEST2_ERROR', String(err && err.stack ? err.stack : err));
  console.log('ELECTRON_LOG', logtext.slice(-2500));
} finally {
  try { electron.kill('SIGTERM'); } catch (_) {}
  await sleep(300);
  process.exit(0);
}
