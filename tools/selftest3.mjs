import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('.');
const SHOTS = path.join(ROOT, 'shots');
const PORT = 9345;
const BIN = process.env.ELECTRON_BIN || path.join(ROOT, 'node_modules/electron/dist/electron');
const SAMPLE = 'QRForge 1.0.0 - اختبار عربي - https://github.com/AdhamHatem05/qrforge';

const electron = spawn(BIN, [ROOT, `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let logtext = '';
electron.stdout.on('data', (d) => (logtext += d));
electron.stderr.on('data', (d) => (logtext += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (_) {}
    await sleep(500);
  }
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
  const page = (await browser.pages()).find((p) => p.url().includes('index.html'));
  await page.waitForSelector('#f-text', { timeout: 20000 });
  await sleep(400);

  const chrome = spawn('google-chrome', ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--user-data-dir=/tmp/chrome-qrview', '--no-first-run', '--app=file:///tmp/qrview.html',
    '--window-position=0,0', '--window-size=760,780'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let clog = '';
  chrome.stderr.on('data', (d) => (clog += d));
  await sleep(7000);

  await page.click('.nav[data-view="read"]');
  await sleep(300);
  await page.click('#btn-region');
  await sleep(2500);
  const overlay = (await browser.pages()).find((p) => p.url().includes('overlay.html'));
  if (!overlay) throw new Error('no overlay; pages=' + (await browser.pages()).map((p) => p.url()).join(','));
  await overlay.bringToFront();
  await sleep(600);
  await overlay.mouse.move(2, 2);
  await overlay.mouse.down();
  await overlay.mouse.move(1275, 815, { steps: 14 });
  await sleep(250);
  await overlay.mouse.up();
  await sleep(3500);

  await page.bringToFront();
  await sleep(400);
  const res = await page.evaluate(() => {
    const img = document.querySelector('#read-thumb img');
    return {
      text: document.getElementById('read-text').value,
      status: document.getElementById('read-status').textContent,
      dims: document.getElementById('read-dims').textContent,
      src: img ? img.src : null
    };
  });
  console.log('FULLREGION', JSON.stringify({ text: res.text, status: res.status, dims: res.dims, matches: res.text === SAMPLE }));
  if (res.src) {
    fs.writeFileSync(path.join(SHOTS, 'region-full.png'), Buffer.from(res.src.split(',')[1], 'base64'));
    console.log('saved region-full.png');
  }
  console.log('CHROME_LOG', clog.slice(-600).replace(/\n/g, ' | '));
  await page.screenshot({ path: path.join(SHOTS, '07-full-region.png') });
} catch (err) {
  console.log('ERR', String(err && err.message ? err.message : err));
  console.log('ELECTRON_LOG', logtext.slice(-800).replace(/\n/g, ' | '));
} finally {
  try { electron.kill('SIGTERM'); } catch (_) {}
  await sleep(300);
  process.exit(0);
}
