import * as db from './db.js';
import { SOURCES, RULES, STATUS_LABEL, PARAMS, TIP_AREAS } from './sources.js';
import { getParams, safeUrl } from './params.js';
import { dailyGoals, weeklyGoals, percent, level, limitLevel, LEVEL_LABEL, EVAL_HOUR } from './goals.js';

import { renderProfile, renderMeasureForm, daysSinceLastMeasurement, MEASURE_REMIND_DAYS } from './body.js';
import { renderTraining, renderDay, renderWorkout, renderTemplates, renderTemplate, renderExercises, renderExercise, renderExerciseForm, setProgressRow } from './workout.js';
import { TYPES, typeKey } from './training.js';
import { renderNutrition, renderAddFood, renderEntry, renderFoods, renderFoodForm, renderMealPlans, renderMealPlan, renderRecipe, setNutritionProgressRow } from './nutrition.js';
import { renderHealth } from './health.js';
import { renderSupplements, renderSupplementForm, supplementsCard } from './supplements.js';
import { $, h, toast, todayISO, fmtDate, sourceRef, fmtNum, plural, svgEl, setHeaderAction } from './ui.js';
export { h, toast, todayISO } from './ui.js';

// ---------- Obrazovky ----------
const VIEWS = {
  prehlad: { title: 'Prehľad', render: renderOverview },
  cvicenie: { title: 'Cvičenie', render: renderTraining },
  den: { title: 'Deň', render: renderDay, parent: 'cvicenie' },
  trening: { title: 'Tréning', render: renderWorkout, parent: 'cvicenie' },
  sablony: { title: 'Šablóny tréningov', render: renderTemplates, parent: 'cvicenie' },
  sablona: { title: 'Šablóna', render: renderTemplate, parent: 'sablony' },
  cviky: { title: 'Cviky a história', render: renderExercises, parent: 'cvicenie' },
  cvik: { title: 'Cvik', render: renderExercise, parent: 'cviky' },
  'cvik-novy': { title: 'Vlastný cvik', render: renderExerciseForm, parent: 'cviky' },
  vyziva: { title: 'Výživa', render: renderNutrition },
  jedlo: { title: 'Pridať jedlo', render: renderAddFood, parent: 'vyziva' },
  zaznam: { title: 'Upraviť záznam', render: renderEntry, parent: 'vyziva' },
  potraviny: { title: 'Moje potraviny', render: renderFoods, parent: 'vyziva' },
  potravina: { title: 'Potravina', render: renderFoodForm, parent: 'potraviny' },
  recept: { title: 'Uvarené jedlo', render: renderRecipe, parent: 'potraviny' },
  jedalnicky: { title: 'Jedálničky', render: renderMealPlans, parent: 'vyziva' },
  jedalnicek: { title: 'Jedálniček', render: renderMealPlan, parent: 'jedalnicky' },
  zdravie: { title: 'Zdravotný súhrn', render: renderHealth, parent: 'viac' },
  vitaminy: { title: 'Vitamíny', render: renderSupplements, parent: 'viac' },
  vitamin: { title: 'Upraviť vitamín', render: renderSupplementForm, parent: 'vitaminy' },
  viac: { title: 'Viac', render: renderMore },
  zdroje: { title: 'Zdroje', render: renderSources, parent: 'viac' },
  tipy: { title: 'Pravidlá a moje tipy', render: renderTips, parent: 'viac' },
  profil: { title: 'Profil a merania', render: renderProfile, parent: 'prehlad' },
  meranie: { title: 'Meranie', render: renderMeasureForm, parent: 'profil' },
  tip: { title: 'Tip', render: renderTipForm, parent: 'tipy' },
};

// Vlastné tipy pre danú oblasť – zobrazia sa v sekciách Cvičenie / Výživa / Zdravie.
export async function tipsFor(area) {
  const tips = (await db.getAll('tips')).filter((t) => t.active && (t.area === area || t.area === 'Všeobecné'));
  return tips.map(tipCard);
}

function tipSourceEl(t) {
  const url = safeUrl(t.url);
  if (!t.source && !url) return null;
  return h('span', { class: 'src mine' }, 'Tvoj zdroj: ',
    t.source || '', url ? [t.source ? ' – ' : '', h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'odkaz')] : null);
}

function tipCard(t) {
  const p = t.param ? PARAMS[t.param] : null;
  return h('div', { class: 'rule' + (t.active ? '' : ' inactive') },
    t.title ? h('p', {}, h('strong', {}, t.title)) : null,
    t.text ? h('p', {}, t.text) : null,
    p ? h('p', { class: 'small' }, `Mení: ${p.label} → ${fmtNum(t.value)} ${p.unit}`) : null,
    h('span', { class: 'badge mine' }, 'Môj tip'), ' ', h('span', { class: 'small muted' }, t.area),
    tipSourceEl(t),
  );
}


// Súbor s tipmi: { format: 'fitness-app-tips', tips: [...] } – pridá/aktualizuje podľa id, nič nemaže.
async function importTipsFile(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.format !== 'fitness-app-tips' || !Array.isArray(data.tips)) throw new Error('Toto nie je súbor s tipmi.');
    const clean = [];
    for (const x of data.tips) {
      if (!x || typeof x !== 'object' || !x.id) continue;
      const p = x.param ? PARAMS[x.param] : null;
      if (x.param && !p) throw new Error(`Neznáme číslo: ${x.param}`);
      const v = p ? Number(x.value) : null;
      if (p && !(v >= p.min && v <= p.max)) throw new Error(`${p.label}: hodnota mimo rozsahu ${p.min}–${p.max}.`);
      const now = new Date().toISOString();
      clean.push({ id: 'file-' + String(x.id).slice(0, 60), title: String(x.title || '').slice(0, 120), text: String(x.text || ''),
        source: String(x.source || ''), url: String(x.url || ''), area: TIP_AREAS.includes(x.area) ? x.area : 'Všeobecné',
        param: p ? x.param : null, value: v, active: x.active !== false, createdAt: now, updatedAt: now });
    }
    if (!clean.length) throw new Error('V súbore nie sú žiadne tipy.');
    const existing = new Set((await db.getAll('tips')).map((t) => t.id));
    const upd = clean.filter((t) => existing.has(t.id)).length;
    if (!confirm(`Pridať ${clean.length - upd} ${plural(clean.length - upd, 'tip', 'tipy', 'tipov')}${upd ? ` a aktualizovať ${upd}` : ''}?\n\n` + clean.map((t) => '• ' + t.title).join('\n'))) return;
    for (const t of clean) await db.put('tips', t);
    toast('Tipy načítané.'); route();
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Súbor sa nedá prečítať.' : e.message);
  }
}

async function renderTips() {
  const tipFile = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importTipsFile });
  const params = await getParams();
  const tips = (await db.getAll('tips')).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const byArea = {};
  for (const p of Object.values(params)) (byArea[p.area] ||= []).push(p);

  return h('div', {},
    h('section', { class: 'card' },
      h('p', {}, 'Tu si môžeš pridať vlastný tip alebo odporúčanie z výskumu. Tip môže zmeniť niektoré číslo, podľa ktorého appka plánuje cvičenie a stravu. Zdroj je nepovinný.'),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: '#tip' }, '+ Pridať tip'),
        h('button', { class: 'btn secondary', onclick: () => tipFile.click() }, 'Načítať tipy zo súboru')),
      tipFile,
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Moje tipy'),
      tips.length ? tips.map((t) => h('div', {},
        tipCard(t),
        h('div', { class: 'row' },
          h('a', { class: 'btn secondary small-btn', href: '#tip?' + encodeURIComponent(t.id) }, 'Upraviť'),
          h('button', { class: 'btn secondary small-btn', onclick: async () => {
            t.active = !t.active; t.updatedAt = new Date().toISOString();
            await db.put('tips', t); route();
          } }, t.active ? 'Vypnúť' : 'Zapnúť'),
        ),
      )) : h('p', { class: 'muted' }, 'Zatiaľ žiadne.'),
    ),
    Object.entries(byArea).map(([area, list]) => h('section', { class: 'card' },
      h('h2', {}, 'Čísla – ' + area),
      list.map((p) => h('div', { class: 'rule' },
        h('p', {}, h('strong', {}, `${p.label}: ${fmtNum(p.value)} ${p.unit}`)),
        p.overriddenBy
          ? [h('span', { class: 'badge mine' }, 'Podľa tvojho tipu'), ' ',
             h('span', { class: 'small muted' }, `(predvolené: ${fmtNum(p.def)} ${p.unit})`),
             tipSourceEl(p.overriddenBy)]
          : [h('span', { class: 'badge ' + p.status }, STATUS_LABEL[p.status]), ' ', p.src ? sourceRef(p.src) : h('span', { class: 'src' }, 'Zmeníš ju vlastným tipom (Pridať tip → Zmeniť číslo).')],
      )),
    )),
  );
}

async function renderTipForm() {
  const id = decodeURIComponent(location.hash.split('?')[1] || '');
  const t = (id && (await db.get('tips', id))) || { id: db.newId(), area: 'Všeobecné', active: true };
  const isNew = !id;

  const area = h('select', { name: 'area' }, TIP_AREAS.map((a) => h('option', { value: a, selected: a === t.area }, a)));
  const param = h('select', { name: 'param' },
    h('option', { value: '' }, '— nemení žiadne číslo —'),
    Object.entries(PARAMS).map(([k, p]) => h('option', { value: k, selected: k === t.param }, `${p.area}: ${p.label} (${p.unit})`)));
  const value = h('input', { name: 'value', type: 'number', step: 'any', inputmode: 'decimal', value: t.value ?? '' });
  const hint = h('p', { class: 'small muted' });
  const valueWrap = h('label', {}, 'Nová hodnota', value, hint);
  const syncParam = () => {
    const p = PARAMS[param.value];
    valueWrap.hidden = !p;
    if (p) {
      hint.textContent = `Predvolené: ${fmtNum(p.def)} ${p.unit}. Povolený rozsah ${fmtNum(p.min)}–${fmtNum(p.max)}.`;
      value.min = p.min; value.max = p.max;
    }
  };
  param.addEventListener('change', syncParam);
  syncParam();

  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const p = PARAMS[f.get('param')];
    const v = f.get('value') === '' ? null : Number(String(f.get('value')).replace(',', '.'));
    if (p && !(Number.isFinite(v) && v >= p.min && v <= p.max)) {
      toast(`Hodnota musí byť medzi ${fmtNum(p.min)} a ${fmtNum(p.max)} ${p.unit}.`);
      return;
    }
    if (!String(f.get('title')).trim() && !String(f.get('text')).trim() && !p) {
      toast('Vyplň aspoň názov, text alebo zmenu čísla.');
      return;
    }
    Object.assign(t, {
      title: String(f.get('title')).trim(),
      text: String(f.get('text')).trim(),
      source: String(f.get('source')).trim(),
      url: String(f.get('url')).trim(),
      area: f.get('area'),
      param: p ? f.get('param') : null,
      value: p ? v : null,
      updatedAt: new Date().toISOString(),
      createdAt: t.createdAt || new Date().toISOString(),
    });
    await db.put('tips', t);
    toast('Tip uložený.');
    location.hash = 'tipy';
  } },
    h('p', { class: 'small muted' }, 'Všetky polia sú nepovinné – vyplň, čo chceš.'),
    h('label', {}, 'Názov', h('input', { name: 'title', value: t.title || '', maxlength: 120 })),
    h('label', {}, 'Čo hovorí (vlastnými slovami)', h('textarea', { name: 'text', rows: 4 }, t.text || '')),
    h('label', {}, 'Zdroj (napr. autori, rok, časopis)', h('input', { name: 'source', value: t.source || '' })),
    h('label', {}, 'Odkaz', h('input', { name: 'url', type: 'url', inputmode: 'url', placeholder: 'https://', value: t.url || '' })),
    h('label', {}, 'Oblasť', area),
    h('label', {}, 'Zmeniť číslo v appke', param),
    valueWrap,
    h('p', { class: 'small muted' }, 'Vlastné tipy appka neoveruje.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, 'Uložiť'),
      !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Naozaj zmazať tento tip?')) return;
        await db.del('tips', t.id); toast('Tip zmazaný.'); location.hash = 'tipy';
      } }, 'Zmazať') : null,
    ),
  );
  return form;
}


// Riadok s ukazovateľom plnenia cieľa.
const LIMIT_LABEL = { good: 'v limite', mid: 'blízko limitu', low: 'nad limitom' };
function rowLevel(g, pct) {
  if (g.limit) return limitLevel(pct);
  const lvl = level(pct, g.overLimit);
  // Deň/týždeň ešte beží: nesplnené zatiaľ neutrálne (nie červené).
  return g.pending && (lvl === 'mid' || lvl === 'low') ? 'pending' : lvl;
}

export function progressRow(g) {
  const fmt = (v) => Number(v).toLocaleString('sk-SK', { maximumFractionDigits: g.digits ?? 1 });
  const pct = percent(g.value, g.goal);
  if (pct === null) {
    return h('div', { class: 'progress' },
      h('div', { class: 'progress-head' }, h('span', {}, g.label), h('span', { class: 'muted' }, '—')),
      h('p', { class: 'small muted' }, g.missing || 'Cieľ nie je nastavený.', g.link ? [' ', h('a', { href: g.link }, 'Otvoriť profil')] : null));
  }
  const lvl = rowLevel(g, pct);
  const label = lvl === 'pending' ? 'priebežne' : g.limit ? LIMIT_LABEL[lvl] : LEVEL_LABEL[lvl];
  const fill = h('div', { class: 'fill' });
  fill.style.width = Math.min(pct, 100) + '%'; // cez CSSOM – CSP nepovoľuje atribút style
  return h('div', { class: 'progress ' + lvl },
    h('div', { class: 'progress-head' },
      h('span', {}, g.label),
      h('span', {}, h('strong', { class: 'pv' }, fmt(g.value)), h('span', { class: 'muted' }, ` / ${g.limit ? 'max ' : ''}${fmt(g.goal)} ${g.unit}`))),
    h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.min(pct, 100),
      'aria-label': `${g.label} ${pct} % – ${label}` },
      fill),
    lvl === 'over' ? h('p', { class: 'small over-note' }, `Prekročené o ${pct - 100} %`) : null,
    g.limit && pct > 100 ? h('p', { class: 'small warn-text' }, `Nad limitom o ${pct - 100} %`) : null,
  );
}

// Veľký krúžok pre energiu.
export function energyRing(g) {
  const pct = percent(g.value, g.goal);
  const R = 52, C = 2 * Math.PI * R;
  const lvl = pct === null ? 'pending' : rowLevel(g, pct);
  const arc = svgEl('circle', { cx: 60, cy: 60, r: R, class: 'ring-fg ' + lvl + (pct ? '' : ' zero'), 'stroke-dasharray': `${(Math.min(pct || 0, 100) / 100) * C} ${C}`, transform: 'rotate(-90 60 60)' });
  return h('div', { class: 'ring-wrap' },
    h('div', { class: 'ring' },
      svgEl('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svgEl('circle', { cx: 60, cy: 60, r: R, class: 'ring-bg' }), arc),
      h('div', { class: 'ring-txt' },
        h('strong', {}, Math.round(g.value).toLocaleString('sk-SK')),
        h('span', { class: 'small muted' }, g.goal ? `z ${g.goal.toLocaleString('sk-SK')} kcal` : 'kcal'))),
    pct === null ? h('p', { class: 'small muted ring-note' }, g.missing || '', ' ', h('a', { href: '#profil' }, 'Otvoriť profil'))
      : lvl === 'over' ? h('p', { class: 'small over-note ring-note' }, `Prekročené o ${pct - 100} %`)
      : h('p', { class: 'small muted ring-note' }, g.value < g.goal ? `Zostáva ${Math.round(g.goal - g.value).toLocaleString('sk-SK')} kcal` : 'Cieľ splnený'),
  );
}

function colorLegend() {
  return h('details', { class: 'legend-info' },
    h('summary', {}, 'ⓘ Čo znamenajú farby'),
    h('p', { class: 'small muted' },
      h('span', { class: 'dot good' }), ' splnené (≥ 90 %)  ', h('span', { class: 'dot mid' }), ' takmer (70–89 %)  ', h('span', { class: 'dot low' }), ' málo (< 70 %)', h('br'),
      h('span', { class: 'dot pending' }), ` priebežne – deň ešte beží, farbu ukáže po ${EVAL_HOUR}:00 (týždeň v nedeľu večer)`, h('br'),
      h('span', { class: 'dot over' }), ' energia nad 110 % = prekročené', h('br'),
      'Soľ a nasýtené tuky sú limity: zelená = v limite, oranžová = blízko, červená = nad limitom.'));
}

function placeholder(text) {
  return h('section', { class: 'card' }, h('p', { class: 'muted' }, text));
}

async function renderOverview() {
  const last = await db.get('settings', 'lastBackup');
  const days = last ? Math.floor((Date.now() - new Date(last.value).getTime()) / 864e5) : null;
  const today = todayISO();
  const [daily, weekly, since, todaysW] = await Promise.all([dailyGoals(today), weeklyGoals(today), daysSinceLastMeasurement(), db.byDateRange('workouts', today, today)]);
  const g = Object.fromEntries(daily.map((x) => [x.key, x]));
  const order = ['protein', 'fiber', 'water', 'sleep', 'salt', 'satFat'];

  // Pripomienky len vtedy, keď sú naozaj potrebné.
  const nudges = [];
  if (since === null || since >= MEASURE_REMIND_DAYS) nudges.push(h('a', { class: 'nudge', href: '#meranie' },
    h('span', {}, since === null ? 'Zapíš prvé meranie tela' : `Posledné meranie pred ${since} dňami – čas na nové`), h('span', { class: 'edit-btn' }, '›')));
  if (days === null || days > 7) nudges.push(h('a', { class: 'nudge', href: '#viac' },
    h('span', {}, days === null ? 'Ešte nemáš zálohu dát' : `Posledná záloha pred ${days} dňami`), h('span', { class: 'edit-btn' }, '›')));

  return h('div', {},
    h('section', { class: 'card' },
      h('div', { class: 'ex-head' }, h('h2', {}, 'Tréning dnes'), h('a', { class: 'small', href: '#den?' + today }, '+ Pridať')),
      todaysW.length ? todaysW.map((w) => h('a', { class: 'list-item edit-row', href: '#trening?' + encodeURIComponent(w.id) },
        h('span', { class: 'edit-row-text' }, h('span', { class: 'tbadge t-' + typeKey(w.type) }, TYPES[w.type]?.label), ' ', w.title || '', w.done ? h('span', { class: 'done-mark' }, ' ✓ hotovo') : ''),
        h('span', { class: 'edit-btn' }, '›'))) : h('p', { class: 'muted' }, 'Na dnes nič naplánované.'),
    ),
    h('section', { class: 'card' },
      h('div', { class: 'ex-head' }, h('h2', {}, 'Jedlo a regenerácia'), h('span', { class: 'small muted' }, fmtDate(today))),
      energyRing(g.kcal),
      h('div', { class: 'compact' }, order.map((k) => progressRow(g[k]))),
      colorLegend(),
    ),
    await supplementsCard(today),
    h('section', { class: 'card' },
      h('h2', {}, 'Tento týždeň'),
      h('div', { class: 'compact' }, weekly.map(progressRow)),
    ),
    nudges.length ? h('section', { class: 'card nudges' }, nudges) : null,
  );
}

async function renderMore() {
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: onImportFile });

  return h('div', {},
    h('section', { class: 'card' },
      h('h2', {}, 'Záloha dát'),
      h('p', { class: 'muted' }, 'Záloha je jeden súbor .json so všetkými tvojimi dátami. Ulož si ho do Súborov / iCloud Drive. Neposiela sa nikam automaticky.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: onExport }, 'Exportovať zálohu'),
        h('button', { class: 'btn secondary', onclick: () => fileInput.click() }, 'Importovať zálohu'),
      ),
      fileInput,
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Úložisko'),
      h('p', {}, persisted === null ? 'Prehliadač nehlási stav úložiska.' :
        persisted ? 'Úložisko je trvalé – prehliadač ho sám nezmaže.' :
        'Úložisko nie je označené ako trvalé. Na iPhone pridaj appku na plochu a pravidelne zálohuj.'),
      est ? h('p', { class: 'muted' }, `Využité: ${(est.usage / 1024 / 1024).toFixed(2)} MB`) : null,
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Zdravie'),
      h('div', { class: 'row' },
        h('a', { class: 'btn secondary', href: '#vitaminy' }, 'Vitamíny'),
        h('a', { class: 'btn secondary', href: '#zdravie' }, 'Zdravotný súhrn')),
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Pravidlá a moje tipy'),
      h('p', { class: 'muted' }, 'Čísla, podľa ktorých appka plánuje. Pridaj vlastný tip z výskumu a prispôsob ich.'),
      h('a', { class: 'btn secondary', href: '#tipy' }, 'Otvoriť'),
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Zdroje a overenie čísel'),
      h('p', { class: 'muted' }, 'Všetky pravidlá, ktoré appka používa, s citáciou a stavom overenia.'),
      h('a', { class: 'btn secondary', href: '#zdroje' }, 'Zobraziť zdroje'),
    ),
    resetCard(),
    h('section', { class: 'card' },
      h('p', { class: 'muted small' }, 'Appka neposkytuje lekársku radu. Pri zdravotných otázkach sa obráť na lekára.'),
    ),
  );
}

// ---------- Vymazanie údajov (napr. testovacích) ----------
const RESET_GROUPS = [
  { key: 'workouts', label: 'Tréningy', on: true, stores: ['workouts'] },
  { key: 'foodLog', label: 'Zapísané jedlá', on: true, stores: ['foodLog'] },
  { key: 'journal', label: 'Denník (spánok, energia, voda, odškrtnuté vitamíny)', on: true, stores: ['journal'] },
  { key: 'body', label: 'Merania tela a váha', on: true, stores: ['bodyWeight', 'health'] },
  { key: 'plans', label: 'Jedálničky a šablóny tréningov', on: true, stores: ['mealPlan', 'templates'] },
  { key: 'exercises', label: 'Vlastné cviky', on: true, stores: ['exercises'] },
  { key: 'ownFoods', label: 'Moje potraviny a uvarené jedlá', on: true, foods: (f) => !f.ext },
  { key: 'profile', label: 'Profil (výška, dátum narodenia, aktivita)', on: true, settings: ['profile', 'lastBackup'] },
  { key: 'rohlik', label: 'Potraviny z Rohlíka', on: false, foods: (f) => f.ext === 'rohlik' },
  { key: 'nd', label: 'NutriDatabáze', on: false, foods: (f) => f.ext === 'nd' },
  { key: 'tips', label: 'Moje tipy', on: false, stores: ['tips'] },
  { key: 'supps', label: 'Zoznam vitamínov', on: false, settings: ['supplements'] },
  { key: 'med', label: 'Zdravotný súhrn', on: false, settings: ['medSummary'] },
];

function resetCard() {
  const boxes = RESET_GROUPS.map((g) => ({ g, el: h('input', { type: 'checkbox', checked: g.on }) }));
  return h('section', { class: 'card' },
    h('h2', {}, 'Vymazať údaje'),
    h('p', { class: 'muted' }, 'Napríklad testovacie údaje pred začiatkom. Predvolene sa vymaže všetko, čo si zapisovala, a ostanú importy (Rohlík, NutriDatabáze, tipy, vitamíny, súhrn). Najprv si urob zálohu.'),
    boxes.map(({ g, el }) => h('label', { class: 'check-row' }, el, h('span', {}, g.label))),
    h('button', { class: 'btn danger', onclick: async () => {
      const chosen = boxes.filter((b) => b.el.checked).map((b) => b.g);
      if (!chosen.length) return toast('Nič nie je vybraté.');
      if (!confirm('Natrvalo vymazať z tohto zariadenia:\n\n' + chosen.map((g) => '• ' + g.label).join('\n') + '\n\nToto sa nedá vrátiť (iba zo zálohy). Pokračovať?')) return;
      for (const g of chosen) {
        for (const st of g.stores || []) for (const r of await db.getAll(st)) await db.del(st, r.id);
        for (const id of g.settings || []) await db.del('settings', id);
        if (g.foods) for (const f of (await db.getAll('foods')).filter(g.foods)) await db.del('foods', f.id);
      }
      toast('Vymazané.'); route();
    } }, 'Vymazať vybrané'),
  );
}

function renderSources() {
  const groups = {};
  for (const r of RULES) (groups[r.area] ||= []).push(r);
  return h('div', {},
    h('section', { class: 'card' },
      h('p', {}, 'Čísla sú overené v pôvodných publikáciách (PubMed, PubMed Central, EFSA). Pri každom je uvedené, či bolo overené v plnom texte, len v abstrakte, alebo vôbec.'),
    ),
    Object.entries(groups).map(([area, rules]) =>
      h('section', { class: 'card' },
        h('h3', {}, area),
        rules.map((r) => h('div', { class: 'rule' },
          h('p', {}, r.text),
          h('span', { class: 'badge ' + r.status }, STATUS_LABEL[r.status]),
          ' ',
          sourceRef(r.src),
        )),
      )),
  );
}

// ---------- Záloha ----------
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Na iPhone/iPade otvorí ponuku Zdieľať (Uložiť do Súborov). Inde, alebo keď
// zdieľanie zlyhá (napr. „Permission denied" vo Windows), súbor stiahne.
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function onExport() {
  let file;
  try {
    const data = await db.exportAll();
    const name = `fitness-zaloha-${todayISO()}.json`;
    file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  } catch (e) {
    console.error(e);
    toast('Export zlyhal: ' + e.message);
    return;
  }
  let shared = false;
  if (IS_IOS && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      shared = true;
    } catch (e) {
      if (e.name === 'AbortError') return; // používateľka zrušila
      console.warn('Zdieľanie zlyhalo, sťahujem súbor:', e);
    }
  }
  if (!shared) downloadFile(file);
  await db.put('settings', { id: 'lastBackup', value: new Date().toISOString() });
  toast(shared ? 'Záloha je pripravená.' : 'Záloha sa stiahla: ' + file.name);
}

async function onImportFile(ev) {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    const counts = db.inspectBackup(obj);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleString('sk-SK') : 'neznámy dátum';
    if (!confirm(`Záloha z ${when} obsahuje ${total} záznamov.\n\nImport NAHRADÍ všetky súčasné dáta v appke. Pokračovať?`)) return;
    await db.importAll(obj);
    toast('Záloha bola obnovená.');
    route();
  } catch (e) {
    console.error(e);
    toast(e instanceof SyntaxError ? 'Súbor nie je platný JSON.' : e.message);
  }
}

// ---------- Navigácia ----------
async function route(keepScroll = false) {
  const key = location.hash.slice(1).split('?')[0] || 'prehlad';
  const view = VIEWS[key] || VIEWS.prehlad;
  $('#title').textContent = view.title;
  $('#back').hidden = !view.parent;
  $('#back').onclick = () => (location.hash = view.parent);
  let active = key;
  while (VIEWS[active]?.parent) active = VIEWS[active].parent;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + active));
  const main = $('#main');
  setHeaderAction(null);
  try {
    const content = await view.render();
    main.replaceChildren(content);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('section', { class: 'card warn' }, 'Chyba: ' + e.message));
  }
  if (!keepScroll) window.scrollTo(0, 0);
}

async function init() {
  window.addEventListener('hashchange', () => route());
  window.addEventListener('rerender', () => route(true));
  setProgressRow(progressRow);
  setNutritionProgressRow(progressRow);
  await db.openDB();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  route();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW:', e));
  }
}

init();
