'use strict';

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const val = (id) => (document.getElementById(id) || {}).value || '';
const toastEl = $('#toast');
let toastTimer = null;

function toast(msg, kind) {
  toastEl.textContent = msg;
  toastEl.className = 'toast show' + (kind === 'error' ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 2200);
}

function esc(v) {
  return String(v || '').replace(/([\\;,:"])/g, '\\$1');
}

/* ------------------------------------------------------------------ */
/* create                                                              */
/* ------------------------------------------------------------------ */

const state = { type: 'text', text: '', ready: false };
const preview = $('#preview');
const meta = $('#preview-meta');
const emptyEl = $('#preview-empty');
const actionButtons = ['#btn-share', '#btn-save', '#btn-copy'];

function buildPayload() {
  switch (state.type) {
    case 'text':
      return val('f-text').trim();
    case 'url': {
      const raw = val('f-url').trim();
      if (!raw) return '';
      return /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw;
    }
    case 'wifi': {
      const ssid = val('f-wifi-ssid').trim();
      if (!ssid) return '';
      const enc = val('f-wifi-enc') || 'WPA';
      let out = 'WIFI:T:' + enc + ';S:' + esc(ssid) + ';';
      if (enc !== 'nopass') out += 'P:' + esc(val('f-wifi-pass')) + ';';
      if ($('#f-wifi-hidden').checked) out += 'H:true;';
      return out + ';';
    }
    case 'contact': {
      const first = val('f-vc-first').trim();
      const last = val('f-vc-last').trim();
      const org = val('f-vc-org').trim();
      const title = val('f-vc-title').trim();
      const phone = val('f-vc-phone').trim();
      const email = val('f-vc-email').trim();
      const url = val('f-vc-url').trim();
      const adr = val('f-vc-adr').trim();
      if (!first && !last && !org && !phone && !email) return '';
      const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + last + ';' + first + ';;;', 'FN:' + [first, last].filter(Boolean).join(' ')];
      if (org) lines.push('ORG:' + org);
      if (title) lines.push('TITLE:' + title);
      if (phone) lines.push('TEL;TYPE=CELL:' + phone);
      if (email) lines.push('EMAIL:' + email);
      if (url) lines.push('URL:' + (/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url));
      if (adr) lines.push('ADR;TYPE=WORK:;;' + adr + ';;;;');
      lines.push('END:VCARD');
      return lines.join('\r\n');
    }
    case 'email': {
      const to = val('f-em-to').trim();
      const subject = val('f-em-subject').trim();
      const body = val('f-em-body');
      if (!to && !subject && !body) return '';
      const params = [];
      if (subject) params.push('subject=' + encodeURIComponent(subject));
      if (body) params.push('body=' + encodeURIComponent(body));
      return 'mailto:' + to + (params.length ? '?' + params.join('&') : '');
    }
    case 'phone': {
      const num = val('f-ph-number').replace(/[^\d+]/g, '');
      return num ? 'tel:' + num : '';
    }
    default:
      return '';
  }
}

let renderTimer = null;

function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 140);
}

function setActions(enabled) {
  actionButtons.forEach((sel) => { $(sel).disabled = !enabled; });
}

async function render() {
  const text = buildPayload();
  state.text = text;
  if (!text) {
    state.ready = false;
    emptyEl.classList.remove('hide');
    meta.textContent = 'No code yet';
    setActions(false);
    return;
  }
  try {
    await QRCode.toCanvas(preview, text, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 1024,
      color: { dark: '#000000', light: '#ffffff' }
    });
    preview.style.width = '';
    preview.style.height = '';
  } catch (err) {
    state.ready = false;
    emptyEl.classList.remove('hide');
    meta.textContent = 'That text is too long for one QR code';
    setActions(false);
    return;
  }
  state.ready = true;
  emptyEl.classList.add('hide');
  setActions(true);
  meta.textContent = text.length + ' characters · error correction M · PNG ' + preview.width + '×' + preview.height;
}

function fileFromCanvas() {
  return new Promise((resolve) => {
    preview.toBlob((blob) => {
      if (!blob) return resolve(null);
      resolve(new File([blob], 'qrforge.png', { type: 'image/png' }));
    }, 'image/png');
  });
}

async function shareImage() {
  if (!state.ready) return;
  const file = await fileFromCanvas();
  if (!file) return toast('Could not build the image', 'error');
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'QR code' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  downloadImage();
}

function downloadImage() {
  if (!state.ready) return;
  const a = document.createElement('a');
  a.href = preview.toDataURL('image/png');
  a.download = 'qrforge.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('Saved to your downloads');
}

async function copyImage() {
  if (!state.ready) return;
  try {
    if (!navigator.clipboard || !window.ClipboardItem) throw new Error('unsupported');
    const blob = await new Promise((r) => preview.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Image copied');
  } catch (err) {
    toast('This browser cannot copy images. Use Share or Save.', 'error');
  }
}

/* ------------------------------------------------------------------ */
/* read                                                                */
/* ------------------------------------------------------------------ */

const video = $('#video');
const scanState = $('#scan-state');
const resultBox = $('#result');
const resultStatus = $('#result-status');
const copyResultBtn = $('#btn-copy-result');
const camBtn = $('#btn-cam');
const scanCanvas = document.createElement('canvas');

let stream = null;
let scanning = false;
let lastTick = 0;

function setScanState(msg) { scanState.textContent = msg; }

function showResult(text, note) {
  resultBox.value = text;
  resultStatus.textContent = note;
  copyResultBtn.disabled = !text;
}

function stopCamera(msg) {
  scanning = false;
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  video.srcObject = null;
  camBtn.textContent = 'Start camera';
  if (msg) setScanState(msg);
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setScanState('This browser has no camera access');
    return;
  }
  setScanState('Starting camera...');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
  } catch (err) {
    const name = err && err.name ? err.name : 'Error';
    setScanState(name === 'NotAllowedError' ? 'Camera permission was blocked' : 'Camera unavailable (' + name + ')');
    return;
  }
  video.srcObject = stream;
  try { await video.play(); } catch (_) {}
  camBtn.textContent = 'Stop camera';
  setScanState('Point at a QR code');
  scanning = true;
  requestAnimationFrame(tick);
}

function tick() {
  if (!scanning) return;
  if (video.readyState >= 2 && video.videoWidth) {
    const now = performance.now();
    if (now - lastTick > 120) {
      lastTick = now;
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      scanCanvas.width = w;
      scanCanvas.height = h;
      const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h);
      const found = window.jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (found && found.data) {
        onScanned(found);
        return;
      }
    }
  }
  requestAnimationFrame(tick);
}

function onScanned(found) {
  if (navigator.vibrate) navigator.vibrate(40);
  stopCamera('Code found');
  showResult(found.data, 'Read from the camera · ' + found.data.length + ' characters');
  toast('Code read');
}

function decodeImageElement(img) {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const longest = Math.max(natW, natH);
  const targets = [Math.min(longest, 2000)];
  if (longest > 1400) targets.push(1400);
  if (longest > 800) targets.push(800);
  const unique = targets.filter((v, i) => targets.indexOf(v) === i);
  for (const target of unique) {
    const ratio = target / longest;
    const w = Math.max(1, Math.round(natW * ratio));
    const h = Math.max(1, Math.round(natH * ratio));
    scanCanvas.width = w;
    scanCanvas.height = h;
    const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = target !== unique[0];
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const found = window.jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (found && found.data) return found;
  }
  return null;
}

async function decodeFile(file) {
  if (!file) return;
  showResult('', 'Reading the image...');
  copyResultBtn.disabled = true;
  const url = URL.createObjectURL(file);
  const img = new Image();
  const loaded = new Promise((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
  });
  img.src = url;
  const ok = await loaded;
  URL.revokeObjectURL(url);
  if (!ok) {
    resultStatus.textContent = 'That image could not be opened';
    return;
  }
  const found = decodeImageElement(img);
  if (!found) {
    showResult('', 'No QR code could be read in this image');
    return;
  }
  if (navigator.vibrate) navigator.vibrate(30);
  showResult(found.data, 'Read from an image · ' + found.data.length + ' characters');
}

/* ------------------------------------------------------------------ */
/* wiring                                                              */
/* ------------------------------------------------------------------ */

$$('.switch-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    $$('.switch-btn').forEach((b) => {
      const on = b === btn;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + view));
    if (view === 'read' && !stream) startCamera();
    if (view === 'create' && stream) stopCamera('Camera is off');
  });
});

$$('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    state.type = chip.dataset.type;
    $$('.chip').forEach((c) => c.classList.toggle('on', c === chip));
    $$('.fields').forEach((f) => f.classList.toggle('on', f.dataset.fields === state.type));
    render();
  });
});

['f-text', 'f-url', 'f-wifi-ssid', 'f-wifi-pass', 'f-wifi-enc', 'f-wifi-hidden', 'f-vc-first', 'f-vc-last',
 'f-vc-org', 'f-vc-title', 'f-vc-phone', 'f-vc-email', 'f-vc-url', 'f-vc-adr', 'f-em-to', 'f-em-subject',
 'f-em-body', 'f-ph-number'].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', scheduleRender);
  el.addEventListener('change', scheduleRender);
});

$('#btn-share').addEventListener('click', shareImage);
$('#btn-save').addEventListener('click', downloadImage);
$('#btn-copy').addEventListener('click', copyImage);

camBtn.addEventListener('click', () => {
  if (stream) stopCamera('Camera is off');
  else startCamera();
});

$('#gallery').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) decodeFile(file);
  e.target.value = '';
});

copyResultBtn.addEventListener('click', async () => {
  const text = resultBox.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast('Text copied');
  } catch (err) {
    resultBox.select();
    if (document.execCommand) document.execCommand('copy');
    toast('Text copied');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && stream) stopCamera('Camera is off');
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

render();
