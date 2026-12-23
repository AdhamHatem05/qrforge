'use strict';

const { ipcRenderer } = require('electron');
const QRCode = require('qrcode');
const jsQR = require('jsqr');

/* ------------------------------------------------------------------ */
/* state                                                               */
/* ------------------------------------------------------------------ */

const state = {
  type: 'text',
  text: '',
  version: 0,
  modules: 0,
  px: 0,
  ecc: 'M',
  ready: false
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.prototype.slice.call(document.querySelectorAll(sel));

/* ------------------------------------------------------------------ */
/* payload builders                                                    */
/* ------------------------------------------------------------------ */

function esc(v) {
  return String(v || '').replace(/([\\;,:"])/g, '\\$1');
}

function val(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function buildPayload() {
  switch (state.type) {
    case 'text':
      return val('f-text');
    case 'url': {
      const raw = val('f-url');
      if (!raw) return '';
      return /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw;
    }
    case 'wifi': {
      const ssid = val('f-wifi-ssid');
      if (!ssid) return '';
      const enc = document.getElementById('f-wifi-enc').value;
      const pass = val('f-wifi-pass');
      const hidden = document.getElementById('f-wifi-hidden').checked;
      let out = 'WIFI:T:' + enc + ';S:' + esc(ssid) + ';';
      if (enc !== 'nopass') out += 'P:' + esc(pass) + ';';
      if (hidden) out += 'H:true;';
      return out + ';';
    }
    case 'contact': {
      const first = val('f-vc-first');
      const last = val('f-vc-last');
      const org = val('f-vc-org');
      const title = val('f-vc-title');
      const phone = val('f-vc-phone');
      const email = val('f-vc-email');
      const url = val('f-vc-url');
      const adr = val('f-vc-adr');
      if (!first && !last && !org && !phone && !email) return '';
      const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
      lines.push('N:' + last + ';' + first + ';;;');
      lines.push('FN:' + [first, last].filter(Boolean).join(' '));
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
      const to = val('f-em-to');
      const subject = val('f-em-subject');
      const body = document.getElementById('f-em-body').value;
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

function suggestedName() {
  const base = state.text.replace(/\s+/g, '-').replace(/[^A-Za-z0-9._-]+/g, '').slice(0, 32);
  return base || 'qrcode';
}

/* ------------------------------------------------------------------ */
/* QR generation                                                       */
/* ------------------------------------------------------------------ */

function renderToCanvas(text, ecc, size, margin) {
  const qr = QRCode.create(text, { errorCorrectionLevel: ecc });
  const n = qr.modules.size;
  const data = qr.modules.data;
  const total = n + margin * 2;
  const scale = Math.max(1, Math.floor(size / total));
  const px = total * scale;

  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000000';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (data[y * n + x]) {
        ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
      }
    }
  }
  return { canvas, version: qr.version, modules: n, px };
}

let previewTimer = null;

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(updatePreview, 110);
}

function updatePreview() {
  const text = buildPayload();
  state.text = text;
  const ecc = document.getElementById('opt-ecc').value;
  const size = parseInt(document.getElementById('opt-size').value, 10);
  const margin = parseInt(document.getElementById('opt-margin').value, 10);
  state.ecc = ecc;

  const empty = $('#preview-empty');
  const meta = $('#preview-meta');
  const preview = $('#preview');
  const buttons = ['#btn-png', '#btn-svg', '#btn-copy'];

  if (!text) {
    state.ready = false;
    empty.classList.remove('is-hidden');
    meta.textContent = 'No code yet';
    buttons.forEach((b) => { $(b).disabled = true; });
    return;
  }

  let out;
  try {
    out = renderToCanvas(text, ecc, size, margin);
  } catch (err) {
    state.ready = false;
    empty.classList.remove('is-hidden');
    meta.textContent = 'This content is too long for one QR code';
    buttons.forEach((b) => { $(b).disabled = true; });
    return;
  }

  preview.width = out.px;
  preview.height = out.px;
  const ctx = preview.getContext('2d');
  ctx.drawImage(out.canvas, 0, 0);

  state.ready = true;
  state.version = out.version;
  state.modules = out.modules;
  state.px = out.px;
  empty.classList.add('is-hidden');
  buttons.forEach((b) => { $(b).disabled = false; });

  const chars = text.length;
  meta.textContent =
    'Version ' + out.version + ' \u00b7 ' + out.modules + '\u00d7' + out.modules + ' modules \u00b7 ' +
    out.px + '\u00d7' + out.px + ' px \u00b7 ECC ' + ecc + ' \u00b7 ' + chars + ' character' + (chars === 1 ? '' : 's');
}

function currentPngDataUrl() {
  const preview = $('#preview');
  return preview.toDataURL('image/png');
}

async function currentSvg() {
  const size = parseInt(document.getElementById('opt-size').value, 10);
  const margin = parseInt(document.getElementById('opt-margin').value, 10);
  return QRCode.toString(state.text, {
    type: 'svg',
    errorCorrectionLevel: state.ecc,
    margin: margin,
    width: size,
    color: { dark: '#000000ff', light: '#ffffffff' }
  });
}

/* ------------------------------------------------------------------ */
/* create actions                                                      */
/* ------------------------------------------------------------------ */

function setCreateStatus(msg, kind) {
  const el = $('#create-status');
  el.textContent = msg || '';
  el.className = 'status status-line' + (kind ? ' is-' + kind : '');
}

$('#btn-png').addEventListener('click', async () => {
  if (!state.ready) return;
  setCreateStatus('Saving\u2026');
  const res = await ipcRenderer.invoke('qr:save-png', { dataUrl: currentPngDataUrl(), suggested: suggestedName() });
  if (!res.saved) { setCreateStatus('Save cancelled.'); return; }
  setCreateStatus('Saved ' + res.path + ' (' + Math.round(res.bytes / 1024) + ' KB)', 'ok');
});

$('#btn-svg').addEventListener('click', async () => {
  if (!state.ready) return;
  setCreateStatus('Saving\u2026');
  const svg = await currentSvg();
  const res = await ipcRenderer.invoke('qr:save-svg', { svg, suggested: suggestedName() });
  if (!res.saved) { setCreateStatus('Save cancelled.'); return; }
  setCreateStatus('Saved ' + res.path, 'ok');
});

$('#btn-copy').addEventListener('click', async () => {
  if (!state.ready) return;
  const res = await ipcRenderer.invoke('qr:copy-image', { dataUrl: currentPngDataUrl() });
  if (!res.copied) { setCreateStatus('Could not copy the image.', 'error'); return; }
  setCreateStatus('Image copied to the clipboard (' + res.size.width + '\u00d7' + res.size.height + ' px).', 'ok');
});

/* ------------------------------- batch ------------------------------- */

$('#btn-batch').addEventListener('click', async () => {
  const raw = document.getElementById('batch-input').value;
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const status = $('#batch-status');
  status.className = 'status';
  if (!lines.length) {
    status.textContent = 'Add at least one line.';
    status.className = 'status is-error';
    return;
  }
  const ecc = document.getElementById('opt-ecc').value;
  const size = parseInt(document.getElementById('opt-size').value, 10);
  const margin = parseInt(document.getElementById('opt-margin').value, 10);

  const items = [];
  for (let i = 0; i < lines.length; i++) {
    let out;
    try {
      out = renderToCanvas(lines[i], ecc, size, margin);
    } catch (err) {
      status.textContent = 'Line ' + (i + 1) + ' is too long for one QR code. Nothing was exported.';
      status.className = 'status is-error';
      return;
    }
    const slug = lines[i].replace(/\s+/g, '-').replace(/[^A-Za-z0-9._-]+/g, '').slice(0, 32) || 'qr';
    const name = String(i + 1).padStart(3, '0') + '-' + slug;
    items.push({ name: name, dataUrl: out.canvas.toDataURL('image/png') });
  }

  status.textContent = 'Exporting ' + items.length + ' file' + (items.length === 1 ? '' : 's') + '\u2026';
  const res = await ipcRenderer.invoke('qr:save-batch', { items: items });
  if (!res.saved) { status.textContent = 'Export cancelled.'; return; }
  status.textContent = 'Exported ' + res.count + ' PNG' + (res.count === 1 ? '' : 's') + ' to ' + res.dir;
  status.className = 'status is-ok';
});

/* ------------------------------------------------------------------ */
/* view switching                                                      */
/* ------------------------------------------------------------------ */

$$('.nav').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.getAttribute('data-view');
    $$('.nav').forEach((b) => b.classList.toggle('is-active', b === btn));
    $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === 'view-' + view));
  });
});

$$('#type-switch .seg').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.type = btn.getAttribute('data-type');
    $$('#type-switch .seg').forEach((b) => b.classList.toggle('is-active', b === btn));
    $$('.fields').forEach((f) => f.classList.toggle('is-active', f.getAttribute('data-fields') === state.type));
    updatePreview();
  });
});

['f-text', 'f-url', 'f-wifi-ssid', 'f-wifi-pass', 'f-wifi-enc', 'f-wifi-hidden', 'f-vc-first', 'f-vc-last',
 'f-vc-org', 'f-vc-title', 'f-vc-phone', 'f-vc-email', 'f-vc-url', 'f-vc-adr', 'f-em-to', 'f-em-subject',
 'f-em-body', 'f-ph-number'].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', schedulePreview);
  el.addEventListener('change', schedulePreview);
});

['opt-ecc', 'opt-size', 'opt-margin'].forEach((id) => {
  document.getElementById(id).addEventListener('change', updatePreview);
});

/* ------------------------------------------------------------------ */
/* reading                                                             */
/* ------------------------------------------------------------------ */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image could not be decoded'));
    img.src = src;
  });
}

function setReadStatus(msg, kind) {
  const el = $('#read-status');
  el.textContent = msg || '';
  el.className = 'status status-line' + (kind ? ' is-' + kind : '');
}

function clearResult() {
  $('#read-text').value = '';
}

async function decodeSource(dataUrl, name) {
  clearResult();
  $('#read-thumb').innerHTML = '<img src="' + dataUrl + '" alt="" />';
  $('#read-source').textContent = name || 'image';
  $('#read-dims').textContent = '';

  let img;
  try {
    img = await loadImage(dataUrl);
  } catch (err) {
    setReadStatus('That image could not be opened.', 'error');
    return;
  }

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  $('#read-dims').textContent = natW + ' \u00d7 ' + natH + ' px';

  const longest = Math.max(natW, natH);
  const targets = [Math.min(longest, 4000)];
  if (longest > 1600) targets.push(1600);
  if (longest > 900) targets.push(900);
  const unique = targets.filter((v, i) => targets.indexOf(v) === i);

  setReadStatus('Reading\u2026');
  let result = null;
  let used = 0;

  for (const target of unique) {
    const ratio = target / longest;
    const w = Math.max(1, Math.round(natW * ratio));
    const h = Math.max(1, Math.round(natH * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = target !== unique[0];
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const found = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (found && found.data) {
      result = found;
      used = target;
      break;
    }
  }

  if (!result) {
    setReadStatus('No QR code could be read in this image. If the code is small, blurry or partly cut off, try a tighter crop or a sharper picture.', 'error');
    return;
  }

  $('#read-text').value = result.data;
  const bits = [];
  bits.push('Read a QR code');
  if (result.version) bits.push('version ' + result.version);
  bits.push(result.data.length + ' characters');
  if (used !== longest) bits.push('decoded at ' + used + ' px');
  setReadStatus(bits.join(' \u00b7 '), 'ok');
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

async function decodeFile(file) {
  if (!file) return;
  if (!/^image\//.test(file.type || '')) {
    setReadStatus('That file is not an image.', 'error');
    return;
  }
  const dataUrl = await fileToDataUrl(file);
  await decodeSource(dataUrl, file.name);
}

$('#btn-open').addEventListener('click', () => {
  const input = document.getElementById('file-input');
  input.value = '';
  input.click();
});

document.getElementById('file-input').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) decodeFile(file);
});

$('#btn-paste').addEventListener('click', async () => {
  const res = await ipcRenderer.invoke('qr:read-clipboard');
  if (!res.ok) {
    setReadStatus('The clipboard has no image. Copy a screenshot or picture first.', 'error');
    return;
  }
  await decodeSource(res.dataUrl, 'clipboard');
});

$('#btn-region').addEventListener('click', async () => {
  setReadStatus('Select the QR code on screen\u2026');
  const res = await ipcRenderer.invoke('qr:capture-region');
  if (!res.ok) {
    if (res.reason === 'cancelled') setReadStatus('Capture cancelled.');
    else if (res.reason === 'too-small') setReadStatus('That selection is too small. Drag over the whole code.', 'error');
    else if (res.reason === 'no-screen') setReadStatus('No screen could be captured.', 'error');
    else setReadStatus('The screen could not be captured' + (res.message ? ': ' + res.message : '.'), 'error');
    return;
  }
  await decodeSource(res.dataUrl, 'screen region ' + res.width + '\u00d7' + res.height);
});

$('#btn-copy-text').addEventListener('click', async () => {
  const text = $('#read-text').value;
  if (!text) return;
  await ipcRenderer.invoke('clipboard:write-text', { text: text });
  const el = $('#copy-status');
  el.textContent = 'Copied.';
  el.className = 'status is-ok';
  setTimeout(() => { el.textContent = ''; el.className = 'status'; }, 1800);
});

/* drag and drop */
const dropZone = $('#drop-zone');
['dragenter', 'dragover'].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.add('is-over'); });
});
['dragleave', 'drop'].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.remove('is-over'); });
});
dropZone.addEventListener('drop', (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) decodeFile(file);
});

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

ipcRenderer.invoke('app:info').then((info) => {
  $('#ver').textContent = 'v' + info.version;
});

updatePreview();
