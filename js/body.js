// Profil a merania tela (váha, kostná hmota, tuk, svaly, voda, bazálny metabolizmus).
import * as db from './db.js';
import { h, toast, todayISO, fmtDate, fmtNum, parseNum, sourceRef } from './ui.js';
import { PAL_LEVELS, bmrFemale, ageFrom } from './goals.js';

// Merané hodnoty. min/max len chránia pred preklepom.
export const METRICS = [
  { key: 'kg', label: 'Váha', unit: 'kg', min: 30, max: 250, digits: 1 },
  { key: 'boneKg', label: 'Kostná hmota', unit: 'kg', min: 0.5, max: 10, digits: 1 },
  { key: 'fatPct', label: 'Telesný tuk', unit: '%', min: 3, max: 70, digits: 1 },
  { key: 'muscleKg', label: 'Svaly', unit: 'kg', min: 10, max: 120, digits: 1 },
  { key: 'waterPct', label: 'Voda', unit: '%', min: 20, max: 80, digits: 1 },
  { key: 'bmrKcal', label: 'Bazálny metabolizmus', unit: 'kcal', min: 600, max: 4000, digits: 0 },
];

export const MEASURE_REMIND_DAYS = 30;

export async function getMeasurements() {
  const rows = await db.getAll('bodyWeight');
  return rows.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export async function daysSinceLastMeasurement() {
  const rows = await getMeasurements();
  if (!rows.length) return null;
  const [y, m, d] = rows[rows.length - 1].date.split('-').map(Number);
  return Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 864e5);
}

// ---------- Obrazovka Profil a merania ----------
export async function renderProfile() {
  const profile = (await db.get('settings', 'profile'))?.value || {};
  const rows = await getMeasurements();
  const since = await daysSinceLastMeasurement();

  return h('div', {},
    since === null || since >= MEASURE_REMIND_DAYS
      ? h('section', { class: 'card warn' },
          h('p', {}, since === null ? 'Zatiaľ nemáš žiadne meranie.' : `Posledné meranie pred ${since} dňami – čas na nové.`),
          h('a', { class: 'btn', href: '#meranie' }, '+ Nové meranie'))
      : h('section', { class: 'card' }, h('div', { class: 'row' },
          h('a', { class: 'btn', href: '#meranie' }, '+ Nové meranie'),
          h('a', { class: 'btn secondary', href: '#meranie?' + encodeURIComponent(rows[rows.length - 1].id) }, 'Upraviť posledné'))),
    renderLatest(rows),
    renderHistory(rows),
    METRICS.map((m) => metricChart(m, rows)).filter(Boolean),
    profileForm(profile, rows),
  );
}

function renderLatest(rows) {
  if (!rows.length) return null;
  return h('section', { class: 'card' },
    h('h2', {}, 'Posledné hodnoty'),
    h('div', { class: 'stats' }, METRICS.map((m) => {
      const withVal = rows.filter((r) => r[m.key] != null);
      if (!withVal.length) return null;
      const last = withVal[withVal.length - 1];
      const prev = withVal[withVal.length - 2];
      const first = withVal[0];
      const diff = (a, b) => {
        const d = a[m.key] - b[m.key];
        return (d > 0 ? '+' : d < 0 ? '−' : '±') + fmtNum(Math.abs(d), m.digits) + ' ' + m.unit;
      };
      return h('div', { class: 'stat' },
        h('div', { class: 'small muted' }, m.label),
        h('div', { class: 'stat-val' }, fmtNum(last[m.key], m.digits), ' ', h('span', { class: 'small' }, m.unit)),
        prev ? h('div', { class: 'small muted' }, 'od minula ', diff(last, prev)) : null,
        withVal.length > 2 ? h('div', { class: 'small muted' }, 'od začiatku ', diff(last, first)) : null,
      );
    })),
  );
}

// Jednoduchý čiarový graf v SVG (bez knižníc).
const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const c of kids) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

function metricChart(m, rows) {
  const pts = rows.filter((r) => r[m.key] != null);
  if (pts.length < 2) return null;
  const W = 340, H = 140, L = 44, R = 10, T = 12, B = 24;
  const t = (r) => { const [y, mo, d] = r.date.split('-').map(Number); return Date.UTC(y, mo - 1, d); };
  const xs = pts.map(t), ys = pts.map((r) => r[m.key]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 === x0) x1 = x0 + 864e5;
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.15 || Math.max(Math.abs(y0) * 0.02, 1);
  y0 -= pad; y1 += pad;
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const d = pts.map((r, i) => `${i ? 'L' : 'M'}${X(t(r)).toFixed(1)},${Y(r[m.key]).toFixed(1)}`).join(' ');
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
    ...pts.map((r) => s('circle', { cx: X(t(r)), cy: Y(r[m.key]), r: 3.5, class: 'pt' },
      s('title', {}, `${fmtDate(r.date)}: ${fmtNum(r[m.key], m.digits)} ${m.unit}`))),
  );
  return h('section', { class: 'card' }, h('h3', {}, `${m.label} (${m.unit})`), svg);
}

function renderHistory(rows) {
  if (!rows.length) return null;
  return h('section', { class: 'card' },
    h('h2', {}, 'História meraní'),
    h('p', { class: 'small muted' }, 'Ťukni na meranie a môžeš ho upraviť alebo zmazať.'),
    [...rows].reverse().map((r) => h('a', { class: 'list-item edit-row', href: '#meranie?' + encodeURIComponent(r.id), 'aria-label': 'Upraviť meranie ' + fmtDate(r.date) },
      h('div', { class: 'edit-row-text' },
        h('strong', {}, fmtDate(r.date)),
        h('span', { class: 'small muted' },
          METRICS.filter((m) => r[m.key] != null).map((m) => `${m.label} ${fmtNum(r[m.key], m.digits)} ${m.unit}`).join(' · ') || '—'),
        r.note ? h('span', { class: 'small muted' }, r.note) : null),
      h('span', { class: 'edit-btn' }, 'Upraviť ›'),
    )),
  );
}

function profileForm(p, rows) {
  const hasMeasuredBmr = rows.some((r) => r.bmrKcal != null);
  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const heightCm = parseNum(f.get('heightCm'));
    if (heightCm !== null && !(heightCm >= 120 && heightCm <= 220)) return toast('Výška musí byť 120–220 cm.');
    const birthDate = String(f.get('birthDate') || '');
    if (birthDate && !(ageFrom(birthDate) >= 18 && ageFrom(birthDate) <= 100)) return toast('Skontroluj dátum narodenia.');
    const value = { heightCm, birthDate: birthDate || null, pal: Number(f.get('pal')), bmrSource: f.get('bmrSource') };
    await db.put('settings', { id: 'profile', value });
    toast('Profil uložený.');
  } },
    h('h2', {}, 'Profil'),
    h('p', { class: 'small muted' }, 'Údaje sú len v tomto zariadení. Slúžia na výpočet energie.'),
    h('label', {}, 'Výška (cm)', h('input', { name: 'heightCm', type: 'number', inputmode: 'decimal', step: 'any', value: p.heightCm ?? '' })),
    h('label', {}, 'Dátum narodenia', h('input', { name: 'birthDate', type: 'date', value: p.birthDate || '' })),
    h('label', {}, 'Úroveň aktivity (PAL)',
      h('select', { name: 'pal' }, PAL_LEVELS.map((l) => h('option', { value: l.value, selected: Number(p.pal || 1.4) === l.value }, l.label))),
      sourceRef('efsa2017')),
    h('label', {}, 'Bazálny metabolizmus pre výpočet energie',
      h('select', { name: 'bmrSource' },
        h('option', { value: 'mifflin', selected: p.bmrSource !== 'measured' }, 'Vypočítať (Mifflin-St Jeor)'),
        h('option', { value: 'measured', selected: p.bmrSource === 'measured' }, 'Z posledného merania')),
      sourceRef('mifflin1990'),
      h('span', { class: 'small muted block' }, hasMeasuredBmr
        ? 'Hodnotu z merania vypočíta tvoja váha alebo prístroj podľa vlastného vzorca. Appka ju neoveruje.'
        : 'Zatiaľ nemáš zapísaný bazálny metabolizmus z merania – použije sa výpočet.')),
    h('button', { class: 'btn', type: 'submit' }, 'Uložiť profil'),
  );
  return form;
}

// ---------- Formulár merania ----------
export async function renderMeasureForm() {
  const id = decodeURIComponent(location.hash.split('?')[1] || '');
  const r = (id && (await db.get('bodyWeight', id))) || { id: db.newId(), date: todayISO() };
  const isNew = !id;

  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const date = String(f.get('date'));
    if (!date) return toast('Zadaj dátum.');
    if (date > todayISO()) return toast('Dátum nemôže byť v budúcnosti.');
    const out = { id: r.id, date, createdAt: r.createdAt || new Date().toISOString(), note: String(f.get('note') || '').trim() };
    let any = false;
    for (const m of METRICS) {
      const v = parseNum(f.get(m.key));
      if (v === null) continue;
      if (!(v >= m.min && v <= m.max)) return toast(`${m.label}: zadaj ${fmtNum(m.min)}–${fmtNum(m.max)} ${m.unit}.`);
      out[m.key] = v;
      any = true;
    }
    if (!any) return toast('Vyplň aspoň jednu hodnotu.');
    await db.put('bodyWeight', out);
    toast(isNew ? 'Meranie uložené.' : 'Zmeny uložené.');
    location.hash = 'profil';
  } },
    h('h2', {}, isNew ? 'Nové meranie' : 'Upraviť meranie'),
    h('p', { class: 'small muted' }, isNew ? 'Vyplň len to, čo máš – ostatné nechaj prázdne.' : 'Zmeň hodnoty a ulož. Vymazaním políčka hodnotu odstrániš.'),
    h('label', {}, 'Dátum', h('input', { name: 'date', type: 'date', required: true, max: todayISO(), value: r.date })),
    METRICS.map((m) => h('label', {}, `${m.label} (${m.unit})`,
      h('input', { name: m.key, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: r[m.key] != null ? String(r[m.key]).replace('.', ',') : '' }))),
    h('label', {}, 'Poznámka (napr. prístroj, ráno nalačno)', h('input', { name: 'note', value: r.note || '' })),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, isNew ? 'Uložiť' : 'Uložiť zmeny'),
      h('a', { class: 'btn secondary', href: '#profil' }, 'Zrušiť'),
      !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Zmazať toto meranie?')) return;
        await db.del('bodyWeight', r.id); toast('Meranie zmazané.'); location.hash = 'profil';
      } }, 'Zmazať') : null,
    ),
  );
  return form;
}
