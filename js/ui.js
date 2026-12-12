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
  for (const c of children.flat()) {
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
  const url = s.doi ? `https://doi.org/${s.doi}` : null;
  return h('span', { class: 'src' }, 'Zdroj: ', url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, s.cite) : s.cite);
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
