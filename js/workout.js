// Obrazovky cvičenia: prehľad s kalendárom, deň, tréning, šablóny, cviky.
import * as db from './db.js';
import { h, toast, todayISO, fmtDate, fmtNum, parseNum, sourceRef, lineChart, rerender, hashArg, norm, emptyState } from './ui.js';
import { getParams } from './params.js';
import { isoAddDays, weekStart, percent, level, sleepFor, weekOpen } from './goals.js';
import {
  TYPES, SELECTABLE_TYPES, typeKey, EQUIPMENT, GROUPS, VOLUME_GROUPS, LIBRARY, LOAD_MODES,
  allExercises, exerciseById, fitsEquipment, groupsForType, suggestLoad, doneSets,
  cardioEquivalentMin, lastPerformance, fmtSet, placeOf, strainInfo,
} from './training.js';

// Riadok s pruhom plnenia – definovaný v app.js, sem sa odovzdá pri štarte.
let progressRow = () => null;
export function setProgressRow(fn) { progressRow = fn; }

const MONTHS = ['január', 'február', 'marec', 'apríl', 'máj', 'jún', 'júl', 'august', 'september', 'október', 'november', 'december'];
const DOW = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

// Značky typov tréningu v kalendári (vlastné SVG, bez externých ikon).
// Hotovo = plná značka, naplánované = len obrys.
const SVGNS = 'http://www.w3.org/2000/svg';
function starPoints(cx, cy, R, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
const ICON_SHAPES = {
  // činka (šikmo – v malej veľkosti najčitateľnejšia)
  sila: [['path', { transform: 'rotate(-45 12 12)', d: 'M1.5 9.5h2V7a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v3.5h8V7a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v2.5h2v5h-2V17a1 1 0 0 1-1 1H17a1 1 0 0 1-1-1v-3.5H8V17a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-2.5h-2z' }]],
  kardio: [['path', { d: 'M12 20.5c-.3 0-.6-.1-.8-.3C6.4 16.1 3 13.1 3 9.3 3 6.5 5.1 4.5 7.7 4.5c1.7 0 3.2.9 4.3 2.3 1.1-1.4 2.6-2.3 4.3-2.3 2.6 0 4.7 2 4.7 4.8 0 3.8-3.4 6.8-8.2 10.9-.2.2-.5.3-.8.3z' }]],
  panvove: [['polygon', { points: starPoints(12, 12.6, 9.5, 4) }]],
  ine: [['circle', { cx: 12, cy: 12, r: 6 }]],
};
export function typeIcon(type, done = true) {
  type = typeKey(type);
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `cicon t-${type}` + (done ? ' done' : ' planned'));
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of ICON_SHAPES[type] || ICON_SHAPES.ine) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}

function typeBadge(type) {
  type = typeKey(type);
  return h('span', { class: 'tbadge t-' + type }, TYPES[type]?.label || type);
}

function workoutSummary(w) {
  if (w.type === 'kardio') {
    const c = w.cardio || {};
    return [c.activityName, c.durationMin ? `${c.durationMin} min` : null, c.intensity === 'vysoka' ? 'vysoká intenzita' : c.durationMin ? 'stredná intenzita' : null,
      c.distanceKm ? `${fmtNum(c.distanceKm)} km` : null].filter(Boolean).join(' · ');
  }
  const ex = w.exercises || [];
  const sets = ex.reduce((a, e) => a + doneSets(e).length, 0);
  const planned = ex.reduce((a, e) => a + (e.sets || []).length, 0);
  return ex.length ? `${ex.length} cvikov · ${sets}/${planned} sérií` : '';
}

// ---------- Týždenný prehľad ----------
export async function weekStats(date) {
  const P = await getParams();
  const from = weekStart(date);
  const to = isoAddDays(from, 6);
  const ws = await db.byDateRange('workouts', from, to);
  const done = ws.filter((w) => w.done);
  const cardio = done.filter((w) => w.type === 'kardio').reduce((a, w) => a + cardioEquivalentMin(w), 0);
  const strengthDays = new Set(done.filter((w) => w.type === 'sila').map((w) => w.date)).size;
  const pelvicDays = new Set(ws.filter((w) => (w.exercises || []).some((e) => e.group === 'panvove' && doneSets(e).length)).map((w) => w.date)).size;
  const vol = Object.fromEntries(VOLUME_GROUPS.map((g) => [g, 0]));
  for (const w of ws) for (const e of w.exercises || []) if (e.group in vol) vol[e.group] += doneSets(e).length;
  return { P, from, to, cardio, strengthDays, pelvicDays, vol };
}

// ---------- Hlavná obrazovka Cvičenie ----------
export async function renderTraining() {
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(hashArg()) ? hashArg() : today.slice(0, 7);
  const st = await weekStats(today);
  const todays = (await db.byDateRange('workouts', today, today));

  return h('div', {},
    h('section', { class: 'card' },
      h('h2', {}, 'Dnes'),
      todays.length ? todays.map(workoutListItem) : emptyState('🌿', 'Na dnes nemáš nič naplánované.'),
      h('a', { class: 'btn', href: '#den?' + today }, '+ Pridať tréning na dnes'),
    ),
    await calendar(month),
    h('section', { class: 'card' },
      h('h2', {}, 'Tento týždeň'),
      progressRow({ label: 'Kardio (ekvivalent strednej intenzity)', unit: 'min', value: st.cardio, goal: st.P.cardioMinWeek.value, pending: weekOpen(today) }),
      progressRow({ label: 'Silový tréning', unit: 'dni', value: st.strengthDays, goal: st.P.strengthDaysWeek.value, pending: weekOpen(today) }),
      h('p', { class: 'small' }, `Panvové dno: ${st.pelvicDays} ${st.pelvicDays === 1 ? 'deň' : 'dní'} tento týždeň`),
      sourceRef('who2020'),
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Série na svalovú skupinu (týždeň)'),
      VOLUME_GROUPS.map((g) => progressRow({ label: GROUPS[g], unit: 'sérií', value: st.vol[g], goal: st.P.setsPerMuscleWeek.value, pending: weekOpen(today) })),
      h('p', { class: 'small muted' }, 'Počítajú sa odškrtnuté série. Každý cvik sa započíta len jeho hlavnej svalovej skupine.'),
      sourceRef('acsm2026'),
    ),
    h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('a', { class: 'btn secondary', href: '#sablony' }, 'Šablóny tréningov'),
        h('a', { class: 'btn secondary', href: '#cviky' }, 'Cviky a história'),
      ),
    ),
  );
}

function workoutListItem(w) {
  return h('a', { class: 'list-item edit-row', href: '#trening?' + encodeURIComponent(w.id) },
    h('div', { class: 'edit-row-text' },
      h('div', {}, typeBadge(w.type), ' ', h('strong', {}, w.title || TYPES[w.type]?.label), w.done ? h('span', { class: 'done-mark' }, ' ✓ hotovo') : null),
      h('span', { class: 'small muted' }, [EQUIPMENT[placeOf(w.equipment)].label, workoutSummary(w)].filter(Boolean).join(' · ')),
    ),
    h('span', { class: 'edit-btn' }, '›'),
  );
}

async function calendar(month) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const start = weekStart(first);
  const lastDay = new Date(y, m, 0).getDate();
  const end = isoAddDays(weekStart(`${month}-${String(lastDay).padStart(2, '0')}`), 6);
  const ws = await db.byDateRange('workouts', start, end);
  const byDate = {};
  for (const w of ws) (byDate[w.date] ||= []).push(w);
  const prev = new Date(y, m - 2, 1), next = new Date(y, m, 1);
  const mm = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const today = todayISO();

  const cells = [];
  for (let d = start; d <= end; d = isoAddDays(d, 1)) {
    const list = byDate[d] || [];
    cells.push(h('a', {
      class: 'cal-day' + (d.slice(0, 7) !== month ? ' other' : '') + (d === today ? ' today' : ''),
      href: '#den?' + d, 'aria-label': fmtDate(d) + (list.length ? ': ' + list.map((w) => TYPES[w.type]?.label).join(', ') : ''),
    },
      h('span', { class: 'cal-num' }, Number(d.slice(8))),
      h('span', { class: 'cal-dots' }, list.slice(0, 4).map((w) => typeIcon(w.type, w.done))),
    ));
  }
  return h('section', { class: 'card' },
    h('div', { class: 'cal-head' },
      h('a', { class: 'cal-nav', href: '#cvicenie?' + mm(prev), 'aria-label': 'Predchádzajúci mesiac' }, '‹'),
      h('h2', {}, `${MONTHS[m - 1]} ${y}`),
      h('a', { class: 'cal-nav', href: '#cvicenie?' + mm(next), 'aria-label': 'Nasledujúci mesiac' }, '›'),
    ),
    h('div', { class: 'cal-grid' }, DOW.map((d) => h('span', { class: 'cal-dow' }, d)), cells),
    h('div', { class: 'small muted cal-legend' },
      SELECTABLE_TYPES.map(([k, t]) => h('span', { class: 'leg-item' }, typeIcon(k, true), ' ', t.label.split(' ')[0])),
      h('div', {}, 'Plná značka = hotovo, obrys = naplánované.')),
  );
}

// ---------- Deň ----------
export async function renderDay() {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(hashArg()) ? hashArg() : todayISO();
  const ws = await db.byDateRange('workouts', date, date);
  const templates = (await db.getAll('templates')).sort((a, b) => a.name.localeCompare(b.name, 'sk'));

  const type = h('select', { name: 'type' }, SELECTABLE_TYPES.map(([k, t]) => h('option', { value: k }, t.label)));
  const equipment = h('select', { name: 'equipment' }, Object.entries(EQUIPMENT).map(([k, e]) => h('option', { value: k }, e.label)));
  const tpl = h('select', { name: 'template' }, h('option', { value: '' }, '— bez šablóny —'),
    templates.map((t) => h('option', { value: t.id }, `${t.name} (${TYPES[t.type]?.label || ''})`)));
  tpl.addEventListener('change', () => {
    const t = templates.find((x) => x.id === tpl.value);
    if (t) { type.value = t.type; equipment.value = placeOf(t.equipment); }
  });

  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const t = templates.find((x) => x.id === tpl.value);
    const w = {
      id: db.newId(), date, type: type.value, equipment: equipment.value,
      title: String(new FormData(form).get('title') || '').trim() || (t ? t.name : ''),
      templateId: t?.id || null, note: t?.note || '', exercises: [], done: false,
      createdAt: new Date().toISOString(),
    };
    if (t) {
      for (const it of t.items || []) {
        const ex = await exerciseById(it.exerciseId);
        if (!ex) continue;
        w.exercises.push(newWorkoutExercise(ex, it));
      }
    }
    if (w.type === 'kardio') w.cardio = { intensity: 'stredna' };
    await db.put('workouts', w);
    location.hash = 'trening?' + encodeURIComponent(w.id);
  } },
    h('h2', {}, 'Pridať tréning'),
    h('label', {}, 'Šablóna (napr. od trénera)', tpl),
    h('label', {}, 'Typ', type),
    h('label', {}, 'Kde', equipment),
    h('label', {}, 'Názov (nepovinné)', h('input', { name: 'title', placeholder: 'napr. Nohy + zadok' })),
    h('button', { class: 'btn', type: 'submit' }, 'Vytvoriť'),
  );

  return h('div', {},
    h('section', { class: 'card' },
      h('h2', {}, fmtDate(date)),
      ws.length ? ws.map(workoutListItem) : h('p', { class: 'muted' }, 'V tento deň nemáš žiadny tréning.'),
    ),
    form,
  );
}

function newWorkoutExercise(ex, it = {}) {
  const n = Math.max(1, Number(it.sets) || (ex.mode === 'cardio' ? 1 : 3));
  return {
    exerciseId: ex.id, name: ex.name, group: ex.group, mode: ex.mode, plannedSets: n,
    target: { reps: it.reps ?? null, kg: it.kg ?? null, sec: it.sec ?? null },
    sets: Array.from({ length: n }, () => ({ reps: it.reps ?? null, kg: it.kg ?? null, sec: it.sec ?? null, done: false })),
  };
}

// ---------- Tréning ----------
let picker = null; // { for: 'workout'|'template', id }

export async function renderWorkout() {
  const id = hashArg();
  const w = await db.get('workouts', id);
  if (!w) return h('section', { class: 'card' }, h('p', {}, 'Tréning sa nenašiel.'), h('a', { class: 'btn', href: '#cvicenie' }, 'Späť'));
  const P = await getParams();
  const save = async () => { w.updatedAt = new Date().toISOString(); await db.put('workouts', w); };

  const parts = [headerCard(w, save)];
  parts.push(await readinessCard(w, save, P));
  if (w.type === 'kardio') parts.push(await cardioCard(w, save));
  {
    for (let i = 0; i < (w.exercises || []).length; i++) parts.push(await exerciseCard(w, i, save));
    parts.push(picker?.for === 'workout' && picker.id === w.id
      ? await pickerCard(w.equipment, w.type, async (ex) => {
          w.exercises.push(newWorkoutExercise(ex)); picker = null; await save(); rerender();
        })
      : h('section', { class: 'card' }, h('button', { class: 'btn secondary', onclick: () => { picker = { for: 'workout', id: w.id }; rerender(); } }, '+ Pridať cvik')));
  }
  parts.push(finishCard(w, save));
  return h('div', {}, parts);
}

// Otvorené na úpravu (inak sa hlavička a „Ako sa cítiš?“ ukážu zbalené v jednom riadku).
const editHead = new Set();
const editReady = new Set();

function headerCard(w, save) {
  const change = (key) => async (ev) => { w[key] = ev.target.value; await save(); if (key !== 'title' && key !== 'note') rerender(); };
  if (!editHead.has(w.id)) {
    return h('section', { class: 'card wk-head' },
      h('div', { class: 'ex-head' },
        h('div', {}, typeBadge(w.type), ' ', h('strong', {}, w.title || ''), w.done ? h('span', { class: 'done-mark' }, ' ✓ hotovo') : null),
        h('button', { type: 'button', class: 'linkbtn', onclick: () => { editHead.add(w.id); rerender(); } }, 'Upraviť')),
      h('p', { class: 'small muted' }, `${fmtDate(w.date)} · ${EQUIPMENT[placeOf(w.equipment)]?.label || ''}${w.done ? '' : ' · naplánované'}`),
      w.note ? h('p', { class: 'small wk-note' }, w.note) : null,
    );
  }
  return h('section', { class: 'card form' },
    h('div', { class: 'ex-head' }, h('h2', {}, 'Upraviť tréning'),
      h('button', { type: 'button', class: 'linkbtn', onclick: () => { editHead.delete(w.id); rerender(); } }, 'Hotovo')),
    h('div', {}, typeBadge(w.type), w.done ? h('span', { class: 'done-mark' }, ' ✓ hotovo') : h('span', { class: 'muted small' }, ' naplánované')),
    h('label', {}, 'Dátum', h('input', { type: 'date', value: w.date, onchange: async (ev) => { if (ev.target.value) { w.date = ev.target.value; await save(); toast('Presunuté na ' + fmtDate(w.date)); } } })),
    h('div', { class: 'two' },
      h('label', {}, 'Typ', h('select', { onchange: change('type') }, SELECTABLE_TYPES.map(([k, t]) => h('option', { value: k, selected: k === typeKey(w.type) }, t.label)))),
      h('label', {}, 'Kde', h('select', { onchange: change('equipment') }, Object.entries(EQUIPMENT).map(([k, e]) => h('option', { value: k, selected: k === placeOf(w.equipment) }, e.label)))),
    ),
    h('label', {}, 'Názov', h('input', { value: w.title || '', onchange: change('title') })),
    h('label', {}, 'Poznámka (vybavenie, pokyny od trénera…)', h('textarea', { rows: 2, onchange: change('note') }, w.note || '')),
  );
}

async function readinessCard(w, save, P) {
  const r = (w.readiness ||= {});
  const scale = (key, label, lowTxt, highTxt) => h('div', { class: 'scale' },
    h('div', { class: 'scale-label' }, label),
    h('div', { class: 'scale-btns' }, [1, 2, 3, 4, 5].map((n) => h('button', {
      type: 'button', class: 'sbtn' + (r[key] === n ? ' on' : ''), 'aria-pressed': r[key] === n ? 'true' : 'false',
      onclick: async () => { r[key] = r[key] === n ? null : n; await save(); rerender(); },
    }, n))),
    h('div', { class: 'scale-ends small muted' }, h('span', {}, lowTxt), h('span', {}, highTxt)),
  );
  const journal = await db.get('journal', w.date);
  if (r.sleepH == null) { const sl = await sleepFor(w.date); if (sl) r.sleepH = Math.round(sl.h * 10) / 10; }
  if (r.energy == null && journal?.energy != null) r.energy = journal.energy;

  const sug = suggestLoad(r, P.sleepH.value);
  const hasInput = r.energy != null || r.sleepH != null || r.sore != null;
  const mode = w.loadMode || (hasInput ? sug.mode : null);

  const setMode = async (m) => {
    const delta = (x) => LOAD_MODES[x]?.setDelta || 0;
    for (const e of w.exercises || []) {
      if (e.mode === 'cardio' || doneSets(e).length) continue;
      const target = Math.max(1, (e.plannedSets || e.sets.length) + delta(m));
      while (e.sets.length > target) e.sets.pop();
      while (e.sets.length < target) e.sets.push({ ...(e.sets[e.sets.length - 1] || {}), done: false });
    }
    w.loadMode = m; await save(); rerender();
  };

  if (hasInput && !editReady.has(w.id)) {
    const bits = [r.energy != null ? `Energia ${r.energy}/5` : null, r.sleepH != null ? `Spánok ${fmtNum(r.sleepH, 1)} h` : null, r.sore != null ? `Svalovica ${r.sore}/5` : null].filter(Boolean);
    return h('section', { class: 'card ready-sum' },
      h('div', { class: 'ex-head' }, h('h3', {}, 'Ako sa cítiš'),
        h('button', { type: 'button', class: 'linkbtn', onclick: () => { editReady.add(w.id); rerender(); } }, 'Zmeniť')),
      h('p', { class: 'small muted' }, bits.join(' · ')),
      h('p', {}, 'Záťaž: ', h('strong', {}, LOAD_MODES[mode]?.label || LOAD_MODES[sug.mode].label),
        w.loadMode && w.loadMode !== sug.mode ? h('span', { class: 'small muted' }, ` (návrh: ${LOAD_MODES[sug.mode].label})`) : null),
      r.sore >= 4 ? h('p', { class: 'small warn-text' }, 'Ak ide o bolesť (nie bežnú svalovicu), cvik vynechaj a prípadne sa poraď s lekárom alebo fyzioterapeutom.') : null,
    );
  }
  return h('section', { class: 'card ready' },
    h('div', { class: 'ex-head' }, h('h3', {}, 'Ako sa dnes cítiš?'),
      hasInput ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { editReady.delete(w.id); rerender(); } }, 'Hotovo') : h('span', { class: 'small muted' }, 'nepovinné')),
    scale('energy', 'Energia', 'žiadna', 'výborná'),
    h('label', { class: 'inline-label' }, 'Spánok minulú noc (h) ',
      h('input', { class: 'num', type: 'text', inputmode: 'decimal', value: r.sleepH != null ? String(r.sleepH).replace('.', ',') : '',
        onchange: async (ev) => {
          const v = parseNum(ev.target.value);
          if (Number.isNaN(v) || (v !== null && (v < 0 || v > 16))) return toast('Spánok zadaj 0–16 h.');
          r.sleepH = v; await save();
          const j = (await db.get('journal', w.date)) || { id: w.date, date: w.date };
          j.sleepH = v; await db.put('journal', j);
          rerender();
        } })),
    scale('sore', 'Svalovica / bolesť', 'žiadna', 'silná'),
    hasInput ? h('div', { class: 'suggest' },
      h('p', {}, 'Návrh: ', h('strong', {}, LOAD_MODES[sug.mode].label), sug.reasons.length ? ` (${sug.reasons.join(', ')})` : ''),
      h('div', { class: 'row' }, Object.entries(LOAD_MODES).map(([k, m]) => h('button', {
        type: 'button', class: 'btn small-btn ' + (mode === k ? '' : 'secondary'), onclick: () => setMode(k),
      }, m.label))),
      mode ? h('p', { class: 'small' }, LOAD_MODES[mode].hint) : null,
      h('span', { class: 'src unverified' }, 'Návrh ľahší/bežný/plný deň je pravidlo appky, nie výsledok štúdie. Rozhoduješ ty.'),
      sourceRef('zourdos2016'),
    ) : h('p', { class: 'small muted' }, 'Vyplň aspoň jedno a appka navrhne záťaž. Fáza cyklu sa do návrhu nezapočítava.'),
    r.sore >= 4 ? h('p', { class: 'small warn-text' }, 'Ak ide o bolesť (nie bežnú svalovicu), cvik vynechaj a prípadne sa poraď s lekárom alebo fyzioterapeutom.') : null,
  );
}

async function cardioCard(w, save) {
  const c = (w.cardio ||= { intensity: 'stredna' });
  const acts = (await allExercises()).filter((e) => e.mode === 'cardio');
  const cardioSi = strainInfo(c.activityId, await warnPrefs());
  const upd = (key, num) => async (ev) => {
    if (num) {
      const v = parseNum(ev.target.value);
      if (Number.isNaN(v) || (v !== null && (v < 0 || v > (key === 'durationMin' ? 600 : 300)))) return toast('Skontroluj hodnotu.');
      c[key] = v;
    } else c[key] = ev.target.value;
    if (key === 'activityId') c.activityName = acts.find((a) => a.id === c.activityId)?.name || '';
    await save();
    if (key === 'activityId') rerender();
  };
  return h('section', { class: 'card form' },
    h('h2', {}, 'Kardio'),
    h('label', {}, 'Aktivita', h('select', { onchange: upd('activityId') }, h('option', { value: '' }, '— vyber —'),
      acts.map((a) => h('option', { value: a.id, selected: a.id === c.activityId }, a.name)))),
    h('div', { class: 'two' },
      h('label', {}, 'Trvanie (min)', h('input', { type: 'text', inputmode: 'decimal', value: c.durationMin ?? '', onchange: upd('durationMin', true) })),
      h('label', {}, 'Vzdialenosť (km)', h('input', { type: 'text', inputmode: 'decimal', value: c.distanceKm != null ? String(c.distanceKm).replace('.', ',') : '', onchange: upd('distanceKm', true) })),
    ),
    h('label', {}, 'Intenzita', h('select', { onchange: async (ev) => { c.intensity = ev.target.value; await save(); } },
      h('option', { value: 'stredna', selected: c.intensity !== 'vysoka' }, 'Stredná'),
      h('option', { value: 'vysoka', selected: c.intensity === 'vysoka' }, 'Vysoká (počíta sa 2×)'))),
    strainNote(cardioSi),
    sourceRef('who2020'),
  );
}

const warnPrefs = async () => (await db.get('settings', 'profile'))?.value?.warn || {};
const strainNote = (si) => si ? h('p', { class: 'small info-note' }, `ℹ️ Viac zaťažuje: ${si.label.toLowerCase()}. Šetrnejšie: ${si.alt.join(', ')}. Ak ti ho schválila fyzioterapeutka, pokojne pokračuj.`) : null;

async function exerciseCard(w, i, save) {
  const e = w.exercises[i];
  const si = strainInfo(e.exerciseId, await warnPrefs());
  const last = await lastPerformance(e.exerciseId, w.date, w.id);
  const isHold = e.mode === 'hold';

  const setRow = (s, j) => {
    const num = (key, max, ph) => h('input', {
      class: 'num', type: 'text', inputmode: 'decimal', placeholder: ph, 'aria-label': `Séria ${j + 1} ${ph}`,
      value: s[key] != null ? String(s[key]).replace('.', ',') : '',
      onchange: async (ev) => {
        const v = parseNum(ev.target.value);
        if (Number.isNaN(v) || (v !== null && (v < 0 || v > max))) { ev.target.value = s[key] ?? ''; return toast('Skontroluj hodnotu.'); }
        s[key] = v; await save();
      },
    });
    return h('div', { class: 'set-row' + (s.done ? ' done' : '') },
      h('span', { class: 'set-n' }, j + 1),
      isHold ? num('sec', 3600, 's') : num('reps', 500, 'opak.'),
      num('kg', 500, 'kg'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: s.done, onchange: async (ev) => { s.done = ev.target.checked; await save(); rerender(); } }), ' hotovo'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Odstrániť sériu', onclick: async () => { e.sets.splice(j, 1); await save(); rerender(); } }, '×'),
    );
  };

  const move = async (d) => {
    const k = i + d; if (k < 0 || k >= w.exercises.length) return;
    [w.exercises[i], w.exercises[k]] = [w.exercises[k], w.exercises[i]]; await save(); rerender();
  };

  return h('section', { class: 'card' },
    h('div', { class: 'ex-head' },
      h('a', { href: '#cvik?' + encodeURIComponent(e.exerciseId), class: 'ex-name' }, e.name),
      h('span', { class: 'small muted' }, GROUPS[e.group] || ''),
    ),
    strainNote(si),
    last ? h('p', { class: 'small muted' }, `Minule (${fmtDate(last.date)}): `, last.sets.map((s) => fmtSet(s, e.mode)).join(', '))
      : h('p', { class: 'small muted' }, 'Tento cvik ešte nemáš zapísaný.'),
    e.sets.map(setRow),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn secondary small-btn', onclick: async () => {
        e.sets.push({ ...(e.sets[e.sets.length - 1] || {}), done: false }); await save(); rerender();
      } }, '+ séria'),
      h('button', { type: 'button', class: 'btn secondary small-btn', onclick: () => move(-1), 'aria-label': 'Posunúť vyššie' }, '↑'),
      h('button', { type: 'button', class: 'btn secondary small-btn', onclick: () => move(1), 'aria-label': 'Posunúť nižšie' }, '↓'),
      h('button', { type: 'button', class: 'btn secondary small-btn', onclick: async () => {
        if (!confirm(`Odstrániť cvik „${e.name}“ z tréningu?`)) return;
        w.exercises.splice(i, 1); await save(); rerender();
      } }, 'Odstrániť'),
    ),
  );
}

function finishCard(w, save) {
  return h('section', { class: 'card form' },
    h('label', {}, 'Celkové trvanie (min, nepovinné)', h('input', { type: 'text', inputmode: 'decimal', value: w.durationMin ?? '',
      onchange: async (ev) => { const v = parseNum(ev.target.value); if (Number.isNaN(v)) return; w.durationMin = v; await save(); } })),
    h('div', { class: 'row' },
      w.done
        ? h('button', { class: 'btn secondary', onclick: async () => { w.done = false; await save(); rerender(); } }, 'Označiť ako nedokončený')
        : h('button', { class: 'btn', onclick: async () => {
            const undone = (w.exercises || []).reduce((a, e) => a + e.sets.filter((s) => !s.done).length, 0);
            if (undone && confirm(`${undone} sérií nie je odškrtnutých. Označiť ich všetky ako hotové?`)) {
              for (const e of w.exercises) for (const s of e.sets) s.done = true;
            }
            w.done = true; w.doneAt = new Date().toISOString(); await save(); toast('Tréning dokončený 💪'); rerender();
          } }, '✓ Dokončiť tréning'),
    ),
    h('div', { class: 'row' },
      w.type !== 'kardio' ? h('button', { class: 'btn secondary small-btn', onclick: async () => {
        const name = prompt('Názov šablóny:', w.title || TYPES[w.type]?.label);
        if (!name) return;
        const t = {
          id: db.newId(), name: name.trim(), type: w.type, equipment: w.equipment, note: w.note || '',
          items: (w.exercises || []).map((e) => {
            const s = e.sets[0] || {};
            return { exerciseId: e.exerciseId, sets: e.plannedSets || e.sets.length, reps: s.reps ?? null, kg: s.kg ?? null, sec: s.sec ?? null };
          }),
          createdAt: new Date().toISOString(),
        };
        await db.put('templates', t); toast('Šablóna uložená.');
      } }, 'Uložiť ako šablónu') : null,
      h('button', { class: 'btn secondary small-btn', onclick: async () => {
        const d = prompt('Kopírovať na deň (RRRR-MM-DD):', isoAddDays(w.date, 7));
        if (!d) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return toast('Dátum zadaj v tvare 2026-12-31.');
        const copy = structuredClone(w);
        Object.assign(copy, { id: db.newId(), date: d, done: false, doneAt: null, readiness: {}, loadMode: null, createdAt: new Date().toISOString() });
        for (const e of copy.exercises || []) for (const s of e.sets) s.done = false;
        await db.put('workouts', copy); toast('Skopírované na ' + fmtDate(d));
      } }, 'Kopírovať na iný deň'),
      h('button', { class: 'btn danger small-btn', onclick: async () => {
        if (!confirm('Zmazať celý tréning?')) return;
        await db.del('workouts', w.id); toast('Tréning zmazaný.'); location.hash = 'cvicenie';
      } }, 'Zmazať'),
    ),
  );
}

// ---------- Výber cviku ----------
async function pickerCard(equipment, type, onPick) {
  const all = await allExercises();
  const warn = await warnPrefs();
  let showAll = false;
  const list = h('div', { class: 'pick-list' });
  const search = h('input', { type: 'search', placeholder: 'Hľadať cvik…', 'aria-label': 'Hľadať cvik' });
  const allChk = h('input', { type: 'checkbox' });
  const groups = groupsForType(type);
  const draw = () => {
    const q = norm(search.value.trim());
    const items = all.filter((e) => (showAll || (fitsEquipment(e, equipment) && groups.includes(e.group))) && (!q || norm(e.name).includes(q)));
    list.replaceChildren(...(items.length ? items.map((e) => h('button', { type: 'button', class: 'pick-item', onclick: () => onPick(e) },
      h('span', {}, e.name, strainInfo(e.id, warn) ? h('span', { class: 'info-tag', title: 'Viac zaťažuje ' + strainInfo(e.id, warn).label.toLowerCase() }, ' ℹ️') : null),
      h('span', { class: 'small muted' }, GROUPS[e.group]))) : [h('p', { class: 'muted' }, 'Nič sa nenašlo.')]));
  };
  search.addEventListener('input', draw);
  allChk.addEventListener('change', () => { showAll = allChk.checked; draw(); });
  draw();
  setTimeout(() => search.focus(), 50);
  return h('section', { class: 'card form' },
    h('h2', {}, 'Vyber cvik'),
    search,
    h('label', { class: 'chk' }, allChk, ' Zobraziť všetky cviky (aj z posilňovne)'),
    list,
    h('div', { class: 'row' },
      h('a', { class: 'btn secondary small-btn', href: '#cvik-novy' }, '+ Vlastný cvik'),
      h('button', { type: 'button', class: 'btn secondary small-btn', onclick: () => { picker = null; rerender(); } }, 'Zavrieť'),
    ),
  );
}

// ---------- Šablóny ----------
export async function renderTemplates() {
  const list = (await db.getAll('templates')).sort((a, b) => a.name.localeCompare(b.name, 'sk'));
  return h('div', {},
    h('section', { class: 'card' },
      h('p', {}, 'Šablóna je tréning, ktorý opakuješ – napr. plán od trénera. Pri pridávaní tréningu ju vyberieš a cviky sa predvyplnia.'),
      h('button', { class: 'btn', onclick: async () => {
        const t = { id: db.newId(), name: 'Nová šablóna', type: 'sila', equipment: 'doma', note: '', items: [], createdAt: new Date().toISOString() };
        await db.put('templates', t); location.hash = 'sablona?' + encodeURIComponent(t.id);
      } }, '+ Nová šablóna'),
    ),
    h('section', { class: 'card' },
      list.length ? list.map((t) => h('a', { class: 'list-item edit-row', href: '#sablona?' + encodeURIComponent(t.id) },
        h('div', { class: 'edit-row-text' },
          h('div', {}, typeBadge(t.type), ' ', h('strong', {}, t.name)),
          h('span', { class: 'small muted' }, `${EQUIPMENT[placeOf(t.equipment)].label} · ${t.items.length} cvikov`)),
        h('span', { class: 'edit-btn' }, 'Upraviť ›'))) : h('p', { class: 'muted' }, 'Zatiaľ nemáš žiadne šablóny. Môžeš ich vytvoriť tu alebo z hotového tréningu („Uložiť ako šablónu“).'),
    ),
  );
}

export async function renderTemplate() {
  const t = await db.get('templates', hashArg());
  if (!t) return h('section', { class: 'card' }, h('p', {}, 'Šablóna sa nenašla.'));
  const save = async () => { t.updatedAt = new Date().toISOString(); await db.put('templates', t); };
  const ch = (key, re) => async (ev) => { t[key] = ev.target.value; await save(); if (re) rerender(); };

  const itemRow = async (it, i) => {
    const ex = await exerciseById(it.exerciseId);
    const hold = ex?.mode === 'hold';
    const num = (key, max, label) => h('label', {}, label, h('input', {
      class: 'num', type: 'text', inputmode: 'decimal', value: it[key] != null ? String(it[key]).replace('.', ',') : '',
      onchange: async (ev) => {
        const v = parseNum(ev.target.value);
        if (Number.isNaN(v) || (v !== null && (v < 0 || v > max))) { ev.target.value = it[key] ?? ''; return toast('Skontroluj hodnotu.'); }
        it[key] = v; await save();
      } }));
    return h('div', { class: 'tpl-item' },
      h('div', { class: 'ex-head' }, h('strong', {}, ex?.name || '(zmazaný cvik)'), h('span', { class: 'small muted' }, GROUPS[ex?.group] || '')),
      ex?.mode === 'cardio' ? null : h('div', { class: 'three' },
        num('sets', 20, 'Série'), hold ? num('sec', 3600, 'Sekundy') : num('reps', 500, 'Opakovania'), num('kg', 500, 'kg')),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn secondary small-btn', onclick: async () => { if (i > 0) { [t.items[i - 1], t.items[i]] = [t.items[i], t.items[i - 1]]; await save(); rerender(); } } }, '↑'),
        h('button', { type: 'button', class: 'btn secondary small-btn', onclick: async () => { if (i < t.items.length - 1) { [t.items[i + 1], t.items[i]] = [t.items[i], t.items[i + 1]]; await save(); rerender(); } } }, '↓'),
        h('button', { type: 'button', class: 'btn secondary small-btn', onclick: async () => { t.items.splice(i, 1); await save(); rerender(); } }, 'Odstrániť')),
    );
  };

  return h('div', {},
    h('section', { class: 'card form' },
      h('label', {}, 'Názov', h('input', { value: t.name, onchange: ch('name') })),
      h('div', { class: 'two' },
        h('label', {}, 'Typ', h('select', { onchange: ch('type', true) }, SELECTABLE_TYPES.map(([k, x]) => h('option', { value: k, selected: k === t.type }, x.label)))),
        h('label', {}, 'Kde', h('select', { onchange: ch('equipment', true) }, Object.entries(EQUIPMENT).map(([k, e]) => h('option', { value: k, selected: k === placeOf(t.equipment) }, e.label)))),
      ),
      h('label', {}, 'Poznámka (vybavenie, pokyny od trénera…)', h('textarea', { rows: 3, onchange: ch('note') }, t.note || '')),
    ),
    h('section', { class: 'card form' },
      h('h2', {}, 'Cviky'),
      t.items.length ? await Promise.all(t.items.map(itemRow)) : h('p', { class: 'muted' }, 'Pridaj cviky.'),
    ),
    picker?.for === 'template' && picker.id === t.id
      ? await pickerCard(t.equipment, t.type, async (ex) => {
          t.items.push({ exerciseId: ex.id, sets: ex.mode === 'cardio' ? 1 : 3, reps: null, kg: null, sec: null });
          picker = null; await save(); rerender();
        })
      : h('section', { class: 'card' }, h('button', { class: 'btn secondary', onclick: () => { picker = { for: 'template', id: t.id }; rerender(); } }, '+ Pridať cvik')),
    h('section', { class: 'card' }, h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#sablony' }, 'Hotovo'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm(`Zmazať šablónu „${t.name}“? Tréningy vytvorené z nej ostanú.`)) return;
        await db.del('templates', t.id); location.hash = 'sablony';
      } }, 'Zmazať šablónu'))),
  );
}

// ---------- Cviky a história ----------
export async function renderExercises() {
  const all = await allExercises();
  const ws = await db.getAll('workouts');
  const count = {};
  for (const w of ws) for (const e of w.exercises || []) if (doneSets(e).length) count[e.exerciseId] = (count[e.exerciseId] || 0) + 1;
  const byGroup = {};
  for (const e of all) (byGroup[e.group] ||= []).push(e);
  return h('div', {},
    h('section', { class: 'card' }, h('a', { class: 'btn', href: '#cvik-novy' }, '+ Vlastný cvik')),
    Object.keys(GROUPS).filter((g) => byGroup[g]).map((g) => h('section', { class: 'card' },
      h('h2', {}, GROUPS[g]),
      byGroup[g].map((e) => h('a', { class: 'list-item edit-row', href: '#cvik?' + encodeURIComponent(e.id) },
        h('div', { class: 'edit-row-text' }, h('span', {}, e.name, e.builtin ? '' : ' (vlastný)'),
          h('span', { class: 'small muted' }, placeTags(e.equip) + (count[e.id] ? ` · ${count[e.id]}× cvičené` : ''))),
        h('span', { class: 'edit-btn' }, '›'))),
    )),
  );
}

const EQUIP_TAG = { doma: 'doma', posilnovna: 'posilňovňa' };
const placeTags = (equip) => [...new Set(equip.map((k) => (k === 'posilnovna' ? 'posilňovňa' : 'doma')))].join(', ');

export async function renderExercise() {
  const id = hashArg();
  const ex = await exerciseById(id);
  if (!ex) return h('section', { class: 'card' }, h('p', {}, 'Cvik sa nenašiel.'));
  const ws = (await db.getAll('workouts'))
    .filter((w) => (w.exercises || []).some((e) => e.exerciseId === id && doneSets(e).length))
    .sort((a, b) => b.date.localeCompare(a.date));
  const hist = ws.map((w) => ({ w, sets: doneSets(w.exercises.find((e) => e.exerciseId === id)) }));
  const best = (sets) => Math.max(0, ...sets.map((s) => Number(s.kg) || 0));
  const chartKg = hist.filter((x) => best(x.sets) > 0).map((x) => ({ date: x.w.date, value: best(x.sets) })).reverse();
  const chartSec = ex.mode === 'hold' ? hist.map((x) => ({ date: x.w.date, value: Math.max(0, ...x.sets.map((s) => Number(s.sec) || 0)) })).reverse() : [];

  return h('div', {},
    h('section', { class: 'card' },
      h('h2', {}, ex.name),
      h('p', { class: 'small muted' }, `${GROUPS[ex.group]} · ${placeTags(ex.equip)}`),
      ex.group === 'panvove' ? h('p', { class: 'small' }, 'Správnu techniku si over s fyzioterapeutom.') : null,
      strainNote(strainInfo(ex.id, await warnPrefs())),
      ex.builtin ? null : h('a', { class: 'btn secondary small-btn', href: '#cvik-novy?' + encodeURIComponent(ex.id) }, 'Upraviť cvik'),
    ),
    chartKg.length >= 2 ? h('section', { class: 'card' }, h('h3', {}, 'Najvyššia váha v tréningu (kg)'), lineChart(chartKg, { label: 'kg', unit: 'kg', digits: 1 })) : null,
    chartSec.length >= 2 ? h('section', { class: 'card' }, h('h3', {}, 'Najdlhšia výdrž (s)'), lineChart(chartSec, { label: 's', unit: 's', digits: 0 })) : null,
    h('section', { class: 'card' },
      h('h2', {}, 'História'),
      hist.length ? hist.map(({ w, sets }) => h('a', { class: 'list-item', href: '#trening?' + encodeURIComponent(w.id) },
        h('strong', {}, fmtDate(w.date)),
        h('span', { class: 'small muted' }, sets.map((s) => fmtSet(s, ex.mode)).join(', ')))) : h('p', { class: 'muted' }, 'Zatiaľ žiadne odcvičené série.'),
    ),
  );
}

export async function renderExerciseForm() {
  const id = hashArg();
  const ex = (id && (await db.get('exercises', id))) || { id: 'vlastny-' + db.newId(), equip: ['doma'], group: 'nohyPredne', mode: 'reps' };
  const isNew = !id;
  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name')).trim();
    const equip = f.getAll('equip');
    if (!name) return toast('Zadaj názov.');
    if (!equip.length) return toast('Vyber doma, posilňovňa alebo oboje.');
    Object.assign(ex, { name, group: f.get('group'), mode: f.get('mode'), equip, builtin: false, updatedAt: new Date().toISOString() });
    await db.put('exercises', ex);
    toast('Cvik uložený.');
    history.back();
  } },
    h('h2', {}, isNew ? 'Vlastný cvik' : 'Upraviť cvik'),
    h('label', {}, 'Názov', h('input', { name: 'name', required: true, value: ex.name || '' })),
    h('label', {}, 'Svalová skupina', h('select', { name: 'group' }, Object.entries(GROUPS).map(([k, g]) => h('option', { value: k, selected: k === ex.group }, g)))),
    h('label', {}, 'Zapisuje sa', h('select', { name: 'mode' },
      h('option', { value: 'reps', selected: ex.mode === 'reps' }, 'Opakovania a kg'),
      h('option', { value: 'hold', selected: ex.mode === 'hold' }, 'Výdrž v sekundách'),
      h('option', { value: 'cardio', selected: ex.mode === 'cardio' }, 'Kardio (minúty)'))),
    h('fieldset', {}, h('legend', {}, 'Kde sa dá cvičiť'),
      Object.entries(EQUIP_TAG).map(([k, l]) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', name: 'equip', value: k, checked: ex.equip.some((x) => placeOf(x) === k) }), ' ', l))),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, 'Uložiť'),
      !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Zmazať cvik? Záznamy v histórii tréningov ostanú.')) return;
        ex.deleted = true; await db.put('exercises', ex); location.hash = 'cviky';
      } }, 'Zmazať') : null,
    ),
  );
  return form;
}

export { LIBRARY };
