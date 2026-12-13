// Spoločné pomocné funkcie pre obrazovky.
import { SOURCES } from './sources.js';

// ---------- Pomocné funkcie ----------
export const $ = (sel, root = document) => root.querySelector(sel);

// Bezpečné vytvorenie elementu: h('div', {class:'x', onclick: fn}, 'text', child…)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 3000);
}

export function todayISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
}

// Odkaz na zdroj – zobrazí sa pri každom odporúčaní.
export function sourceRef(key) {
  const s = SOURCES[key];
  if (!s) return h('span', { class: 'src unverified' }, 'Zdroj: pravidlo appky (neoverené)');
  const url = s.doi ? `https://doi.org/${s.doi}` : s.url || null;
  return h('details', { class: 'src' }, h('summary', {}, 'Zdroj'),
    h('span', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, s.cite) : s.cite));
}

export function fmtNum(v, digits = 2) {
  return Number(v).toLocaleString('sk-SK', { maximumFractionDigits: digits });
}

// Číslo z formulára (akceptuje aj desatinnú čiarku). Prázdne → null.
export function parseNum(v) {
  const t = String(v ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

// Jednoduchý čiarový graf v SVG (bez knižníc).
const SVG = 'http://www.w3.org/2000/svg';
export function svgEl(tag, attrs, ...kids) { return s(tag, attrs, ...kids); }
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const c of kids) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// pts: [{date, value}], m: {label, unit, digits}
export function lineChart(pts, m) {
  if (pts.length < 2) return null;
  const W = 340, H = 140, L = 44, R = 10, T = 12, B = 24;
  const t = (r) => { const [y, mo, d] = r.date.split('-').map(Number); return Date.UTC(y, mo - 1, d); };
  const xs = pts.map(t), ys = pts.map((r) => r.value);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 === x0) x1 = x0 + 864e5;
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.15 || Math.max(Math.abs(y0) * 0.02, 1);
  y0 -= pad; y1 += pad;
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const d = pts.map((r, i) => `${i ? 'L' : 'M'}${X(t(r)).toFixed(1)},${Y(r.value).toFixed(1)}`).join(' ');
  const short = (iso) => { const [y, mo, dd] = iso.split('-'); return `${+dd}.${+mo}.${y.slice(2)}`; };

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img',
    'aria-label': `${m.label}: od ${fmtNum(ys[0], m.digits)} do ${fmtNum(ys[ys.length - 1], m.digits)} ${m.unit}` },
    s('line', { x1: L, x2: W - R, y1: Y(y1 - pad), y2: Y(y1 - pad), class: 'grid' }),
    s('line', { x1: L, x2: W - R, y1: Y(y0 + pad), y2: Y(y0 + pad), class: 'grid' }),
    s('text', { x: L - 6, y: Y(y1 - pad) + 4, class: 'axis', 'text-anchor': 'end' }, fmtNum(y1 - pad, m.digits)),
    s('text', { x: L - 6, y: Y(y0 + pad) + 4, class: 'axis', 'text-anchor': 'end' }, fmtNum(y0 + pad, m.digits)),
    s('text', { x: L, y: H - 6, class: 'axis' }, short(pts[0].date)),
    s('text', { x: W - R, y: H - 6, class: 'axis', 'text-anchor': 'end' }, short(pts[pts.length - 1].date)),
    s('path', { d, class: 'line' }),
    ...pts.map((r) => s('circle', { cx: X(t(r)), cy: Y(r.value), r: 3.5, class: 'pt' },
      s('title', {}, `${fmtDate(r.date)}: ${fmtNum(r.value, m.digits)} ${m.unit}`))),
  );
  return svg;
}


// Prekreslí aktuálnu obrazovku bez skoku na začiatok stránky.
export function rerender() {
  window.dispatchEvent(new CustomEvent('rerender'));
}

export function hashArg() {
  return decodeURIComponent(location.hash.split('?')[1] || '');
}

// Parametre v adrese: #obrazovka?date=2026-12-12&meal=obed
export function hashParams() {
  return new URLSearchParams(location.hash.split('?')[1] || '');
}

// Slovenské tvary: plural(1,'položka','položky','položiek')
export function plural(n, one, few, many) {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}

// Vyhľadávanie bez ohľadu na diakritiku a veľkosť písmen.
export function norm(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Tlačidlo „+“ v hornej lište s ponukou (action sheet). items: [{ label, href } | { label, onclick }]
export function setHeaderAction(items) {
  const btn = document.getElementById('hdr-act');
  if (!btn) return;
  btn.hidden = !items?.length;
  btn.onclick = items?.length ? () => openSheet(items) : null;
}
export function openSheet(items) {
  const close = () => back.remove();
  const sheet = h('div', { class: 'sheet', role: 'menu' },
    h('div', { class: 'sheet-group' }, items.map((it) => it.href
      ? h('a', { class: 'sheet-item', role: 'menuitem', href: it.href, onclick: close }, it.label)
      : h('button', { type: 'button', class: 'sheet-item', role: 'menuitem', onclick: () => { close(); it.onclick(); } }, it.label))),
    h('button', { type: 'button', class: 'sheet-item sheet-cancel', onclick: close }, 'Zrušiť'));
  const back = h('div', { class: 'sheet-back', onclick: (ev) => { if (ev.target === back) close(); } }, sheet);
  document.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  window.addEventListener('hashchange', close, { once: true });
  document.body.append(back);
  sheet.querySelector('.sheet-item')?.focus();
}

// Prázdny stav: ikonka, krátky text a (nepovinne) jedna akcia.
export function emptyState(icon, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-ic', 'aria-hidden': 'true' }, icon), h('p', {}, text), action || null);
}
