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
  toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, 2400);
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

/* Egyptian mobile numbers -> international form for wa.me.
   wa.me wants the full number with country code, no plus, no leading zero. */
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('20')) return d;
  if (d.startsWith('0')) return '20' + d.slice(1);
  if (d.length === 10 && d.startsWith('1')) return '20' + d;
  return d;
}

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
    case 'wa': {
      const num = normalizePhone(val('f-wa-phone'));
      if (!num || num.length < 10 || num.length > 15) return '';
      const text = val('f-wa-text').trim();
      return 'https://wa.me/' + num + (text ? '?text=' + encodeURIComponent(text) : '');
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
    meta.textContent = state.type === 'wa' ? 'اكتب رقم صحيح (مثال 01012345678)' : 'لسه مفيش كود';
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
    meta.textContent = 'النص ده طويل أوي على كود واحد';
    setActions(false);
    return;
  }
  state.ready = true;
  emptyEl.classList.add('hide');
  setActions(true);
  meta.textContent = text.length + ' حرف · تصحيح الأخطاء M · PNG ' + preview.width + '×' + preview.height;
  if (state.type === 'wa') {
    const hint = $('#wa-hint');
    const num = normalizePhone(val('f-wa-phone'));
    if (hint) {
      hint.textContent = num
        ? 'الرقم في اللينك: ' + ltr('+' + num) + ' — والرسالة بتتحوّل تلقائي في اللينك.'
        : 'اكتب الرقم بأي شكل، وهيتحوّل لصيغة دولية +20 في اللينك.';
    }
  }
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
  if (!file) return toast('مش قادر أعمل الصورة', 'error');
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
  toast('الكود اتحفظ في صور الموبايل');
}

async function copyImage() {
  if (!state.ready) return;
  try {
    if (!navigator.clipboard || !window.ClipboardItem) throw new Error('unsupported');
    const blob = await new Promise((r) => preview.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('الصورة اتنسخت');
  } catch (err) {
    toast('مش ممكن نسخ الصورة هنا. استخدم مشاركة أو حفظ.', 'error');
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
  inspectResult(text);
}

function stopCamera(msg) {
  scanning = false;
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  video.srcObject = null;
  camBtn.textContent = 'تشغيل الكاميرا';
  if (msg) setScanState(msg);
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setScanState('مفيش وصول للكاميرا في التطبيق ده');
    return;
  }
  setScanState('بيفتح الكاميرا...');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
  } catch (err) {
    const name = err && err.name ? err.name : 'Error';
    setScanState(name === 'NotAllowedError' ? 'صلاحية الكاميرا مرفوضة' : 'الكاميرا مش متاحة (' + name + ')');
    return;
  }
  video.srcObject = stream;
  try { await video.play(); } catch (_) {}
  camBtn.textContent = 'قفل الكاميرا';
  setScanState('وجّه الكاميرا ناحية الكود');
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
  stopCamera('تم قراءة الكود');
  showResult(found.data, 'اتقري من الكاميرا · ' + found.data.length + ' حرف');
  toast('الكود اتقري');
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
  showResult('', 'بيقرا الصورة...');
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
    resultStatus.textContent = 'الصورة مش راضية تفتح';
    return;
  }
  const found = decodeImageElement(img);
  if (!found) {
    showResult('', 'مفيش كود اتقري في الصورة دي');
    return;
  }
  if (navigator.vibrate) navigator.vibrate(30);
  showResult(found.data, 'اتقري من صورة · ' + found.data.length + ' حرف');
}

/* ------------------------------------------------------------------ */
/* link check (local, offline, explainable)                            */
/* ------------------------------------------------------------------ */

const SHORTENERS = new Set([
  'bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly',
  'shorturl.at', 'tiny.cc', 'rebrand.ly', 's.id', 'lnkd.in', 'buff.ly', 'bit.do', 'clck.ru',
  'v.gd', 'tr.im', 't.ly', 'shorturl.ae', 'shorte.st', 'adf.ly', 'tiny.one', 'x.co', 'q.gs',
  'po.st', 'bc.vc', 'u.to', 'cutt.us', 'surl.li', '1url.com', 'urlz.fr', 'shrtco.de', 'trib.al',
  'dlvr.it', 'ift.tt', 'mzl.la', 't.me'
]);

const BRANDS = {
  google: ['google.com', 'google.com.eg', 'google.co.uk', 'gstatic.com', 'googleapis.com', 'youtube.com', 'youtu.be'],
  whatsapp: ['whatsapp.com', 'wa.me', 'whatsapp.net'],
  facebook: ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'],
  instagram: ['instagram.com', 'instagr.am'],
  microsoft: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'microsoftonline.com', 'azure.com'],
  apple: ['apple.com', 'icloud.com'],
  amazon: ['amazon.com', 'amazon.eg', 'amazon.co.uk', 'amazon.de', 'amazon.ae', 'amazon.sa'],
  netflix: ['netflix.com'],
  paypal: ['paypal.com', 'paypal.me'],
  telegram: ['telegram.org', 't.me'],
  twitter: ['twitter.com', 'x.com'],
  linkedin: ['linkedin.com', 'lnkd.in'],
  tiktok: ['tiktok.com'],
  snapchat: ['snapchat.com'],
  github: ['github.com', 'github.io', 'githubusercontent.com'],
  dropbox: ['dropbox.com'],
  binance: ['binance.com'],
  vodafone: ['vodafone.com', 'vodafone.com.eg', 'vf.eg'],
  etisalat: ['etisalat.eg', 'eand.eg'],
  orange: ['orange.eg', 'orange.com'],
  instapay: ['instapay.eg', 'ipn.eg'],
  fawry: ['fawry.com'],
  meeza: ['meeza.com.eg', 'meeza.com'],
  banquemisr: ['banquemisr.com'],
  nbe: ['nbe.com.eg'],
  cib: ['cibeg.com'],
  hsbc: ['hsbc.com', 'hsbc.com.eg'],
  steam: ['steampowered.com', 'steamcommunity.com'],
  playstation: ['playstation.com'],
  epicgames: ['epicgames.com'],
  nvidia: ['nvidia.com'],
  cloudflare: ['cloudflare.com'],
  adobe: ['adobe.com'],
  samsung: ['samsung.com'],
  oppo: ['oppo.com'],
  realme: ['realme.com'],
  tiktokshop: ['tiktokshop.com']
};

const ODD_TLDS = new Set([
  'zip', 'mov', 'top', 'xyz', 'click', 'link', 'rest', 'country', 'gq', 'tk', 'ml', 'cf', 'ga',
  'work', 'loan', 'review', 'kim', 'party', 'science', 'date', 'stream', 'download', 'racing',
  'win', 'bid', 'men', 'cfd', 'buzz', 'icu', 'monster', 'quest', 'cyou', 'sbs', 'lol', 'autos',
  'boats', 'homes', 'makeup', 'skin', 'beauty', 'mom', 'bond', 'cam', 'shop', 'online', 'site',
  'support', 'live', 'fit', 'click', 'bar', 'casa', 'wiki', 'host', 'press'
]);

const DATA_WORDS = [
  'login', 'log-in', 'signin', 'sign-in', 'verify', 'verification', 'password', 'passwd',
  'otp', 'pin', 'wallet', 'payment', 'pay-', 'pay.', 'bank', 'card', 'cvv', 'refund',
  'invoice', 'account', 'update-info', 'secure-', 'confirm', 'unlock', 'recover', 'gift',
  'prize', 'claim', 'free-', 'wallet-', 'بيانات', 'دفع', 'محفظة', 'كارت', 'تحويل', 'جوايز'
];

const BAD_SCHEMES = ['javascript', 'data', 'file', 'content', 'blob', 'about', 'vbscript', 'intent'];

function registrable(host) {
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const twoLevel = ['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'sch', 'mil', 'or', 'ne', 'go'];
  if (twoLevel.indexOf(parts[parts.length - 2]) !== -1) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

function deLeet(s) {
  return String(s).replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e')
    .replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a');
}

function ltr(s) {
  return '\u2066' + s + '\u2069';
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const m = a.length, n = b.length;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}

function parseUrl(text) {
  const raw = String(text || '').trim();
  if (!raw || /\s/.test(raw.split('\n')[0]) && !/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const m = raw.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]+)([^]*)$/i);
  if (m) return { scheme: m[1].toLowerCase(), hostRaw: m[2], rest: m[3] || '', href: raw };
  const s = raw.match(/^([a-z][a-z0-9+.-]*):([^]*)$/i);
  if (s) return { scheme: s[1].toLowerCase(), hostRaw: '', rest: s[2] || '', href: raw };
  if (/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(raw)) {
    return { scheme: 'https', hostRaw: raw.split(/[/?#]/)[0], rest: raw.slice(raw.split(/[/?#]/)[0].length), href: 'https://' + raw };
  }
  return null;
}

function analyzeLink(text) {
  const u = parseUrl(text);
  if (!u) return null;
  const reasons = [];
  const add = (label, level) => { if (!reasons.some((r) => r.label === label)) reasons.push({ label, level }); };

  if (BAD_SCHEMES.indexOf(u.scheme) !== -1) {
    add('مش رابط ويب عادي (' + u.scheme + ')', 'danger');
    return { url: u.href, reasons, verdict: 'danger', openable: false };
  }
  if (u.scheme !== 'http' && u.scheme !== 'https') {
    add('مش رابط ويب (' + u.scheme + ')', 'warn');
    return { url: u.href, reasons, verdict: 'warn', openable: false };
  }

  let host = u.hostRaw.toLowerCase();
  let port = '';
  const at = host.indexOf('@');
  if (at !== -1) {
    add('الرابط فيه @ قبل الدومين، وده خدعة شائعة', 'danger');
    host = host.slice(at + 1);
  }
  const pm = host.match(/^(.*):(\d+)$/);
  if (pm) { host = pm[1]; port = pm[2]; }
  host = host.replace(/\.$/, '');
  const base = registrable(host);
  const labels = host.split('.').filter(Boolean);

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) add('دومين غريب: عنوان IP بدل اسم موقع', 'danger');
  if (labels.some((l) => l.indexOf('xn--') === 0)) add('دومين غريب: حروف مش عربية متشفّرة (xn--)', 'danger');
  if (labels.length > 4) add('دومين غريب: سلسلة دومينات طويلة', 'warn');
  if (port && port !== '80' && port !== '443') add('دومين غريب: بورت غير معتاد (' + port + ')', 'warn');
  if (ODD_TLDS.has(labels[labels.length - 1])) add('دومين غريب: امتداد غير شائع (.' + labels[labels.length - 1] + ')', 'warn');

  if (SHORTENERS.has(base)) add('رابط مختصر (مش باين بيوصل لفين)', 'warn');

  let lookalike = false;
  const brandNames = Object.keys(BRANDS);
  for (let i = 0; i < brandNames.length && !lookalike; i++) {
    const brand = brandNames[i];
    const allowed = BRANDS[brand];
    if (allowed.indexOf(base) !== -1) continue;
    for (let j = 0; j < labels.length; j++) {
      const label = deLeet(labels[j].replace(/-/g, ''));
      if (label.length > 3 && label.indexOf(brand) !== -1) { lookalike = true; break; }
      if (levenshtein(label, brand) === 1) { lookalike = true; break; }
    }
    if (lookalike) {
      add('دومين مشابه لاسم ' + ltr(brand) + ' ومش الموقع الرسمي', 'danger');
    }
  }

  const lowerHref = u.href.toLowerCase();
  if (DATA_WORDS.some((w) => lowerHref.indexOf(w) !== -1)) {
    const known = Object.keys(BRANDS).some((b) => BRANDS[b].indexOf(base) !== -1);
    add('الرابط بيطلب بيانات أو دفع', known ? 'warn' : 'danger');
  }
  if (u.scheme === 'http') add('مش مشفّر (http) — البيانات بتتحول من غير تأمين', 'warn');
  if (reasons.length === 0) add('مفيش علامات خطر ظاهرة', 'ok');

  const danger = reasons.some((r) => r.level === 'danger');
  const warn = reasons.some((r) => r.level === 'warn');
  return {
    url: u.href,
    reasons,
    verdict: danger ? 'danger' : (warn ? 'warn' : 'safe'),
    openable: true
  };
}

const linkCard = $('#link-card');
const linkVerdict = $('#link-verdict');
const linkUrl = $('#link-url');
const linkReasons = $('#link-reasons');
const openLinkBtn = $('#btn-open-link');
let pendingUrl = '';

function hideLinkCard() {
  pendingUrl = '';
  linkCard.hidden = true;
  linkCard.className = 'card link-card';
  linkReasons.innerHTML = '';
  openLinkBtn.disabled = true;
}

function inspectResult(text) {
  const analysis = analyzeLink(text);
  if (!analysis) { hideLinkCard(); return; }
  pendingUrl = analysis.openable ? analysis.url : '';
  linkUrl.textContent = analysis.url;
  linkVerdict.textContent = analysis.verdict === 'danger' ? 'خد بالك: الرابط مش مطمّن'
    : analysis.verdict === 'warn' ? 'خد بالك قبل ما تفتح' : 'الرابط شكله سليم';
  linkCard.className = 'card link-card ' + analysis.verdict;
  linkReasons.innerHTML = '';
  analysis.reasons.forEach((r) => {
    const li = document.createElement('li');
    li.textContent = r.label;
    if (r.level === 'danger') li.className = 'danger';
    linkReasons.appendChild(li);
  });
  openLinkBtn.disabled = !analysis.openable;
  linkCard.hidden = false;
}

function openPendingUrl() {
  if (!pendingUrl) return;
  const url = pendingUrl;
  let ok = false;
  if (window.QRForgeNative && window.QRForgeNative.openUrl) {
    try { ok = window.QRForgeNative.openUrl(url) === true; } catch (e) { ok = false; }
  }
  if (!ok) {
    try { ok = !!window.open(url, '_blank'); } catch (e) { ok = false; }
  }
  if (ok) toast('بيفتح في المتصفح');
  else toast('مش قادر أفتح الرابط', 'error');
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
    if (view === 'create' && stream) stopCamera('الكاميرا مقفولة');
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
 'f-em-body', 'f-ph-number', 'f-wa-phone', 'f-wa-text'].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', scheduleRender);
  el.addEventListener('change', scheduleRender);
});

$('#btn-share').addEventListener('click', shareImage);
$('#btn-save').addEventListener('click', downloadImage);
$('#btn-copy').addEventListener('click', copyImage);

camBtn.addEventListener('click', () => {
  if (stream) stopCamera('الكاميرا مقفولة');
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
    toast('النص اتنسخ');
  } catch (err) {
    resultBox.select();
    if (document.execCommand) document.execCommand('copy');
    toast('النص اتنسخ');
  }
});

openLinkBtn.addEventListener('click', openPendingUrl);
$('#btn-dismiss-link').addEventListener('click', hideLinkCard);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && stream) stopCamera('الكاميرا مقفولة');
});

render();
