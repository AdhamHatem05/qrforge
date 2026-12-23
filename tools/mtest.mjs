import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const OUT = '/workspace/qrforge-mobile/shots';
fs.mkdirSync(OUT, { recursive: true });
const URL = 'http://127.0.0.1:8099/';
const SAMPLE = 'QRForge mobile test - اختبار عربي - https://adhamhatem05.github.io/qrforge/';
const results = {};

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
});

async function run(width, height, tag) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#f-text', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 600));

  await page.click('#f-text');
  await page.type('#f-text', SAMPLE, { delay: 3 });
  await new Promise((r) => setTimeout(r, 900));
  const meta = await page.$eval('#preview-meta', (el) => el.textContent);
  const dataUrl = await page.$eval('#preview', (c) => c.toDataURL('image/png'));
  const png = Buffer.from(dataUrl.split(',')[1], 'base64');
  const pngPath = path.join(OUT, `qr-${tag}.png`);
  fs.writeFileSync(pngPath, png);
  const decoded = PNG.sync.read(png);
  const nodeDecode = jsQR(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height, { inversionAttempts: 'attemptBoth' });
  await page.screenshot({ path: path.join(OUT, `01-create-${tag}.png`) });

  await page.click('.switch-btn[data-view="read"]');
  await new Promise((r) => setTimeout(r, 1500));
  const camState = await page.$eval('#scan-state', (el) => el.textContent);
  const input = await page.$('#gallery');
  await input.uploadFile(pngPath);
  await page.waitForFunction(
    () => /^(Read from|No QR)/.test(document.getElementById('result-status').textContent || ''),
    { timeout: 15000 }
  );
  const resultText = await page.$eval('#result', (el) => el.value);
  const resultStatus = await page.$eval('#result-status', (el) => el.textContent);
  await page.screenshot({ path: path.join(OUT, `02-read-${tag}.png`) });

  const layout = await page.evaluate(() => {
    const sw = document.querySelector('.switch-btn').getBoundingClientRect();
    const btn = document.querySelector('#btn-share').getBoundingClientRect();
    return {
      switchH: Math.round(sw.height),
      buttonH: Math.round(btn.height),
      docW: document.documentElement.scrollWidth,
      winW: window.innerWidth,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1
    };
  });

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 1800));
  const sw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return { registered: !!reg, active: !!(reg && reg.active), controller: !!navigator.serviceWorker.controller };
  });
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel=manifest]');
    const res = await fetch(link.href);
    const json = await res.json();
    return { name: json.name, display: json.display, icons: json.icons.length, start: json.start_url };
  });

  results[tag] = { meta, nodeDecode: nodeDecode ? nodeDecode.data === SAMPLE : false, camState, resultStatus,
    resultMatches: resultText === SAMPLE, layout, sw, manifest, errors: errors.slice(0, 5) };
  console.log(tag, JSON.stringify(results[tag]));
  await page.close();
}

try {
  await run(390, 844, '390x844');
  await run(360, 640, '360x640');
} catch (err) {
  console.log('ERR', String(err && err.stack ? err.stack : err));
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'mtest.json'), JSON.stringify(results, null, 2));
process.exit(0);
