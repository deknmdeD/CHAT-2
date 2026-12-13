/* DocVault — базовые утилиты и набор иконок (SVG, без внешних ресурсов). */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function uid() {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return Array.from(a, x => (x % 36).toString(36)).join('') + Date.now().toString(36).slice(-3);
}

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ---------- иконки ---------- */
const SPRITE = `
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">
<defs>
  <linearGradient id="gF1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6c35f"/><stop offset="1" stop-color="#c99a2e"/></linearGradient>
  <linearGradient id="gF2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf0b0"/><stop offset="1" stop-color="#efc64a"/></linearGradient>
  <linearGradient id="gBin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfd9e6"/><stop offset=".5" stop-color="#f3f7fb"/><stop offset="1" stop-color="#b9c7d8"/></linearGradient>
  <linearGradient id="gLib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc3ec"/><stop offset="1" stop-color="#5f93cf"/></linearGradient>
  <linearGradient id="gUser" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9e6f5"/><stop offset="1" stop-color="#8fb0d6"/></linearGradient>
</defs>

<symbol id="i-folder" viewBox="0 0 48 48">
  <path d="M4.5 11.5a3 3 0 0 1 3-3h10l4 4h19a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3h-33a3 3 0 0 1-3-3z" fill="url(#gF1)" stroke="#a97f1c" stroke-width="1"/>
  <path d="M4.5 19.5h39v18a3 3 0 0 1-3 3h-33a3 3 0 0 1-3-3z" fill="url(#gF2)" stroke="#c39328" stroke-width="1"/>
  <path d="M5.5 20.5h37" stroke="#fffbe2" stroke-width="1" opacity=".9"/>
</symbol>

<symbol id="i-docs" viewBox="0 0 48 48">
  <path d="M9 5h20l6 6v18H9z" fill="#fff" stroke="#8d9bb0"/><path d="M13 12h14M13 16h18M13 20h18" stroke="#b3bfd0"/>
  <path d="M15 8h20l6 6v18H15z" fill="#fff" stroke="#8d9bb0"/><path d="M19 16h14M19 20h18M19 24h18" stroke="#b3bfd0"/>
  <path d="M4.5 22.5a3 3 0 0 1 3-3h9l3 3h21a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3h-33a3 3 0 0 1-3-3z" fill="url(#gLib)" stroke="#3f6fa8"/>
  <path d="M6 26.5h36" stroke="#d9e9fa" opacity=".8"/>
</symbol>

<symbol id="i-bin" viewBox="0 0 48 48">
  <path d="M12 12h24l-2 29a3 3 0 0 1-3 2.7H17a3 3 0 0 1-3-2.7z" fill="url(#gBin)" stroke="#7b8ea8"/>
  <path d="M9 12h30" stroke="#7b8ea8" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M19 8.5h10a1.5 1.5 0 0 1 1.5 1.5v2h-13v-2A1.5 1.5 0 0 1 19 8.5z" fill="#dfe7f1" stroke="#7b8ea8"/>
  <path d="M19 18v18M24 18v18M29 18v18" stroke="#a6b6ca" stroke-width="1.6" stroke-linecap="round"/>
</symbol>

<symbol id="i-bin-full" viewBox="0 0 48 48">
  <path d="M15 12l4-5 5 4 4-6 5 7z" fill="#fff" stroke="#8d9bb0"/>
  <path d="M12 12h24l-2 29a3 3 0 0 1-3 2.7H17a3 3 0 0 1-3-2.7z" fill="url(#gBin)" stroke="#7b8ea8"/>
  <path d="M9 12h30" stroke="#7b8ea8" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M19 18v18M24 18v18M29 18v18" stroke="#a6b6ca" stroke-width="1.6" stroke-linecap="round"/>
</symbol>

<symbol id="i-user" viewBox="0 0 64 64">
  <rect x="1" y="1" width="62" height="62" rx="4" fill="url(#gUser)" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>
  <circle cx="32" cy="24" r="11" fill="#fff"/>
  <path d="M10 58c1-13 10-20 22-20s21 7 22 20z" fill="#fff"/>
</symbol>

<symbol id="i-vault" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-width="2.2"/>
  <circle cx="16" cy="16" r="5.2" fill="none" stroke="currentColor" stroke-width="2"/>
  <path d="M16 3.5v7M16 21.5v7M3.5 16h7M21.5 16h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
</symbol>

<!-- 16px, линейные -->
<symbol id="u-back" viewBox="0 0 16 16"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-fwd" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-up" viewBox="0 0 16 16"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-chev" viewBox="0 0 16 16"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-down" viewBox="0 0 16 16"><path d="M3.5 6L8 10.5 12.5 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-search" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 10l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol>
<symbol id="u-min" viewBox="0 0 16 16"><path d="M4 11.5h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/></symbol>
<symbol id="u-max" viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 5h9" stroke="currentColor" stroke-width="2.4"/></symbol>
<symbol id="u-rest" viewBox="0 0 16 16"><path d="M5.5 5.5v-2h7v7h-2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3.5" y="5.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 6.8h7" stroke="currentColor" stroke-width="2"/></symbol>
<symbol id="u-close" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>
<symbol id="u-pin" viewBox="0 0 16 16"><path d="M9.8 1.8l4.4 4.4-1.4.4-2.2 2.2.2 2.6-1 1-2.5-2.5L3.5 12.5l-.2-.2 3.2-3.3L4 6.5l1-1 2.6.2L9.8 3.5z" fill="currentColor"/></symbol>
<symbol id="u-unpin" viewBox="0 0 16 16"><path d="M9.8 1.8l4.4 4.4-1.4.4-2.2 2.2.2 2.6-1 1-2.5-2.5L3.5 12.5l-.2-.2 3.2-3.3L4 6.5l1-1 2.6.2L9.8 3.5z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></symbol>
<symbol id="u-newfolder" viewBox="0 0 16 16"><path d="M1.5 4a1 1 0 0 1 1-1h3.3l1.3 1.5h6.4a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 7v4M6 9h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></symbol>
<symbol id="u-upload" viewBox="0 0 16 16"><path d="M8 11V2.5M4.5 6L8 2.5 11.5 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 10.5v3h11v-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-download" viewBox="0 0 16 16"><path d="M8 2.5V11M4.5 7.5L8 11l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 10.5v3h11v-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-trash" viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.2 4.5l.6 8.5h6.4l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-restore" viewBox="0 0 16 16"><path d="M3 7.5a5 5 0 1 1 1.6 3.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M2.8 3.8v3.9h3.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-rename" viewBox="0 0 16 16"><path d="M10.5 2.5l3 3L6 13H3v-3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></symbol>
<symbol id="u-cut" viewBox="0 0 16 16"><circle cx="4.5" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="11.5" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 10.3L11 2.5M10.5 10.3L5 2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></symbol>
<symbol id="u-paste" viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="11" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="5.5" y="1.5" width="5" height="3" rx=".8" fill="#fff" stroke="currentColor" stroke-width="1.2"/></symbol>
<symbol id="u-open" viewBox="0 0 16 16"><path d="M2 13V4a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V13z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></symbol>
<symbol id="u-grid" viewBox="0 0 16 16"><rect x="2" y="2" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="9" y="2" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="2" y="9" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="9" y="9" width="5" height="5" fill="none" stroke="currentColor" stroke-width="1.3"/></symbol>
<symbol id="u-list" viewBox="0 0 16 16"><path d="M2 4h3M7 4h7M2 8h3M7 8h7M2 12h3M7 12h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></symbol>
<symbol id="u-details" viewBox="0 0 16 16"><path d="M2 3.5h12M2 6.5h12M2 9.5h12M2 12.5h12" stroke="currentColor" stroke-width="1.3"/><path d="M6 3v10" stroke="currentColor" stroke-width="1.1"/></symbol>
<symbol id="u-check" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-cloud" viewBox="0 0 16 16"><path d="M4.5 12.5a3 3 0 0 1-.4-5.97 4 4 0 0 1 7.7.9A2.6 2.6 0 0 1 11.5 12.5z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></symbol>
<symbol id="u-disk" viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 10h12" stroke="currentColor" stroke-width="1.2"/><circle cx="11.5" cy="11.6" r=".7" fill="currentColor"/></symbol>
<symbol id="u-warn" viewBox="0 0 16 16"><path d="M8 2l6.5 11.5h-13z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 6.5v3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.4" r=".8" fill="currentColor"/></symbol>
<symbol id="u-sync" viewBox="0 0 16 16"><path d="M13 6.5A5 5 0 0 0 3.6 5M3 9.5A5 5 0 0 0 12.4 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M3.2 2.2V5.4h3.2M12.8 13.8v-3.2H9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="u-power" viewBox="0 0 16 16"><path d="M8 1.8v6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4.6 4.2a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></symbol>
<symbol id="u-eye" viewBox="0 0 16 16"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/></symbol>
<symbol id="u-lock" viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/></symbol>
<symbol id="u-fit" viewBox="0 0 16 16"><path d="M2 5.5V2h3.5M14 5.5V2h-3.5M2 10.5V14h3.5M14 10.5V14h-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><rect x="5" y="5" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.2"/></symbol>
<symbol id="u-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="4.8" r=".9" fill="currentColor"/></symbol>
<symbol id="u-desktop" viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 13.5h5M8 11v2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></symbol>
</svg>`;

function ic(name, size = 16, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" aria-hidden="true"><use href="#${name}"/></svg>`;
}

/* Иконка файла: «страница» с цветной полосой типа. Цвета берутся из TYPES (viewer.js). */
function fileIcon(ext, size = 48) {
  const t = (typeof TYPES !== 'undefined' && TYPES[ext]) || null;
  const color = t ? t.color : 'var(--c-txt)';
  const label = (t ? (t.cat ? t.label : t.label) : (ext || 'FILE').toUpperCase()).slice(0, 4);
  const cat = t && t.cat;
  let glyph = '';
  if (cat === 'image') glyph = '<path d="M13 28l6-7 5 5 4-4 7 6z" style="fill:' + color + '" opacity=".85"/><circle cx="31" cy="15" r="2.2" style="fill:' + color + '" opacity=".85"/>';
  else if (cat === 'video') glyph = '<path d="M18 14l12 7-12 7z" style="fill:' + color + '" opacity=".9"/>';
  else if (cat === 'audio') glyph = '<path d="M27 13v12.5a3.2 3.2 0 1 1-1.8-2.9V16l-7 1.6v9a3.2 3.2 0 1 1-1.8-2.9V15z" style="fill:' + color + '" opacity=".9"/>';
  else glyph = '<path d="M14 15h20M14 19.5h20M14 24h14" stroke="#b9c3d2" stroke-width="1.6"/>';
  return `<svg class="ic fi" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M9 3.5h22l9 9V43a1.5 1.5 0 0 1-1.5 1.5h-29.5A1.5 1.5 0 0 1 7.5 43V5A1.5 1.5 0 0 1 9 3.5z" fill="#fff" stroke="#8b97a8"/>
    <path d="M31 3.5v9h9" fill="#e6ebf2" stroke="#8b97a8" stroke-linejoin="round"/>
    ${glyph}
    <rect x="7.5" y="30" width="33" height="10.5" rx="1" style="fill:${color}"/>
    <text x="24" y="38" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="8.2" font-weight="700" fill="#fff">${label}</text>
  </svg>`;
}

function itemIcon(item, size = 48) {
  if (item.t === 'd') return ic('i-folder', size);
  return fileIcon(item.x, size);
}

function typeName(item) {
  if (item.t === 'd') return 'Папка с файлами';
  const t = (typeof TYPES !== 'undefined') && TYPES[item.x];
  return t ? `Файл ${t.label}` : (item.x ? `Файл ${item.x.toUpperCase()}` : 'Файл');
}

function installSprite() {
  const d = document.createElement('div');
  d.innerHTML = SPRITE;
  document.body.prepend(d.firstElementChild);
}
