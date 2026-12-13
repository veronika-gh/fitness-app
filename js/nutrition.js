// Výživa: potraviny z obalu, zápis jedla, jedálničky, denný prehľad.
// Appka NEOBSAHUJE žiadnu databázu potravín – všetky hodnoty zadávaš sama z obalu.
import * as db from './db.js';
import { h, toast, todayISO, fmtDate, fmtNum, parseNum, sourceRef, rerender, hashParams, plural, norm, setHeaderAction, emptyState } from './ui.js';
import { getParams } from './params.js';
import { dailyGoals, isoAddDays } from './goals.js';
import { energyRing } from './widgets.js';
import { inspectNdFile, saveNdFoods } from './ndimport.js';

let progressRow = () => null;
export function setNutritionProgressRow(fn) { progressRow = fn; }

export const MEALS = [
  ['ranajky', 'Raňajky'],
  ['desiata', 'Desiata'],
  ['obed', 'Obed'],
  ['olovrant', 'Olovrant'],
  ['vecera', 'Večera'],
  ['ine', 'Iné / snack'],
];
const MEAL_LABEL = Object.fromEntries(MEALS);
const MAIN_MEALS = ['ranajky', 'obed', 'vecera'];

// Polia v poradí ako na obale (EÚ 1169/2011, príloha XV). Na 100 g alebo 100 ml.
export const NUTRIENTS = [
  { key: 'kcal', label: 'Energia', unit: 'kcal', max: 900, digits: 0 },
  { key: 'fat', label: 'Tuky', unit: 'g', max: 100, digits: 1 },
  { key: 'satFat', label: '– z toho nasýtené mastné kyseliny', unit: 'g', max: 100, digits: 1, optional: true },
  { key: 'carbs', label: 'Sacharidy', unit: 'g', max: 100, digits: 1 },
  { key: 'sugars', label: '– z toho cukry', unit: 'g', max: 100, digits: 1, optional: true },
  { key: 'fiber', label: 'Vláknina', unit: 'g', max: 100, digits: 1, optional: true },
  { key: 'protein', label: 'Bielkoviny', unit: 'g', max: 100, digits: 1 },
  { key: 'salt', label: 'Soľ', unit: 'g', max: 100, digits: 2, optional: true },
];
const NKEYS = NUTRIENTS.map((n) => n.key);

// Energia z makroživín – koeficienty EÚ 1169/2011, príloha XIV.
export function kcalFromMacros(p) {
  return 4 * (p.carbs || 0) + 4 * (p.protein || 0) + 9 * (p.fat || 0) + 2 * (p.fiber || 0);
}

// Hodnoty pre zadané množstvo (gramy/ml) z hodnôt na 100.
export function scale(per100, amount) {
  const out = {};
  for (const k of NKEYS) out[k] = per100[k] == null ? null : (per100[k] * amount) / 100;
  return out;
}

export function sumEntries(rows) {
  const out = Object.fromEntries(NKEYS.map((k) => [k, 0]));
  for (const r of rows) for (const k of NKEYS) out[k] += Number(r[k]) || 0;
  return out;
}

async function getFood(id) {
  return (await db.get('foods', id)) || null;
}
const allFoodsRaw = () => db.getAll('foods');

const unitOf = (f) => (f?.basis === 'ml' ? 'ml' : 'g');
const r0 = (v) => fmtNum(v, 0);
const r1 = (v) => fmtNum(v, 1);

async function foods() {
  const own = (await db.getAll('foods')).filter((f) => !f.deleted && !(f.recipe && !f.recipe.manual && !(f.recipe.items || []).length));
  return own;
}

const recipeTag = (f) => (f.recipe ? h('span', { class: 'rtag' }, 'uvarené jedlo')
  : f.ext === 'rohlik' ? h('span', { class: 'rtag rohlik' }, 'Rohlík')
  : f.ext === 'nd' ? h('span', { class: 'rtag nd' }, 'NutriDatabáze') : null);
// Názov + riadok s výrobcom a zdrojom (Rohlík / NutriDatabáze / uvarené jedlo).
const brandOf = (f) => (f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? f.brand : null);
function foodTitle(f) {
  const b = brandOf(f), tag = recipeTag(f);
  return [h('span', { class: 'food-name' }, f.name),
    b || tag ? h('span', { class: 'food-meta' }, tag, b ? h('span', { class: 'food-brand' }, b) : null) : null];
}

// ---------- Recepty (uvarené jedlá) ----------
// Hodnoty na 100 g = súčet surovín ÷ hmotnosť hotového jedla × 100.
// Predpoklad: varením sa mení hmotnosť (voda), nie energia ani makroživiny – je to odhad.
export function computeRecipe(recipe, foodsById) {
  const items = (recipe.items || []).map((it) => ({ it, f: foodsById[it.foodId] })).filter((x) => x.f && !x.f.deleted && x.it.grams > 0);
  const rawWeight = items.reduce((a, x) => a + x.it.grams, 0);
  const total = {};
  for (const k of NKEYS) {
    const vals = items.map((x) => x.f.per100[k]).filter((v) => v != null);
    total[k] = vals.length ? items.reduce((a, x) => a + ((x.f.per100[k] || 0) * x.it.grams) / 100, 0) : null;
  }
  const weight = recipe.cookedWeight > 0 ? recipe.cookedWeight : rawWeight;
  const per100 = {};
  for (const k of NKEYS) per100[k] = total[k] == null || !weight ? null : (total[k] * 100) / weight;
  const portion = recipe.servings > 0 && weight ? weight / recipe.servings : null;
  return { items, rawWeight, weight, total, per100, portion };
}

async function saveRecipe(f) {
  const byId = Object.fromEntries((await allFoodsRaw()).map((x) => [x.id, x]));
  const c = computeRecipe(f.recipe, byId);
  if (f.recipe.manual) {
    // Hodnoty na 100 g zadané ručne – suroviny sa nepočítajú.
    const m = f.recipe.manualPer100 || {};
    f.per100 = Object.fromEntries(NKEYS.map((k) => [k, m[k] ?? null]));
    const pg = f.recipe.portionGrams > 0 ? f.recipe.portionGrams
      : f.recipe.servings > 0 && f.recipe.cookedWeight > 0 ? f.recipe.cookedWeight / f.recipe.servings : null;
    f.portions = pg ? [{ name: '1 porcia', grams: Math.round(pg) }] : [];
  } else {
    f.per100 = c.per100;
    f.portions = c.portion ? [{ name: '1 porcia', grams: Math.round(c.portion) }] : [];
  }
  f.basis = 'g';
  f.updatedAt = new Date().toISOString();
  await db.put('foods', f);
  return c;
}

// Po zmene potraviny prepočítaj recepty, ktoré ju obsahujú.
async function recomputeRecipesUsing(foodId) {
  for (const r of (await db.getAll('foods')).filter((x) => x.recipe && !x.deleted && !x.recipe.manual && x.recipe.items.some((it) => it.foodId === foodId))) {
    await saveRecipe(r);
  }
}

export async function renderRecipe() {
  const q = hashParams();
  const f = await db.get('foods', q.get('id'));
  if (!f || !f.recipe) return h('section', { class: 'card' }, h('p', {}, 'Recept sa nenašiel.'));
  // Návrat z vytvárania novej potraviny → pridať ju ako surovinu.
  if (q.get('food') && !f.recipe.items.some((it) => it.foodId === q.get('food') && it.grams == null)) {
    f.recipe.items.push({ foodId: q.get('food'), grams: null });
    await saveRecipe(f);
    history.replaceState(null, '', '#recept?id=' + encodeURIComponent(f.id));
  }
  const all = (await allFoodsRaw()).filter((x) => !x.deleted && x.id !== f.id && !x.recipe);
  const byId = Object.fromEntries((await allFoodsRaw()).map((x) => [x.id, x]));
  const c = computeRecipe(f.recipe, byId);
  const save = async (re = true) => { await saveRecipe(f); if (re) rerender(); };

  const numIn = (val, label, onv, max = 20000) => h('input', { class: 'num', type: 'text', inputmode: 'decimal', 'aria-label': label,
    value: val != null ? String(val).replace('.', ',') : '',
    onchange: async (ev) => {
      const v = parseNum(ev.target.value);
      if (Number.isNaN(v) || (v !== null && (v <= 0 || v > max))) { ev.target.value = val ?? ''; return toast('Skontroluj hodnotu.'); }
      await onv(v);
    } });

  // výber suroviny
  const search = h('input', { type: 'search', placeholder: 'Pridať surovinu – hľadať…', 'aria-label': 'Hľadať surovinu' });
  const list = h('div', { class: 'pick-list', hidden: true });
  const draw = () => {
    const s = norm(search.value.trim());
    list.hidden = !s;
    const items = all.filter((x) => norm(x.name + ' ' + (x.brand || '')).includes(s)).slice(0, 30);
    list.replaceChildren(...(items.length ? items.map((x) => h('button', { type: 'button', class: 'pick-item', onclick: async () => {
      f.recipe.items.push({ foodId: x.id, grams: null }); await save();
    } }, h('span', {}, x.name, x.brand ? h('span', { class: 'muted' }, ` · ${x.brand}`) : null)))
      : [h('p', { class: 'muted pad' }, 'Nič sa nenašlo.')]));
  };
  search.addEventListener('input', draw);

  const missingGrams = f.recipe.items.some((it) => !(it.grams > 0));
  const manual = !!f.recipe.manual;
  const nameCard = h('section', { class: 'card form' },
    h('label', {}, 'Názov jedla', h('input', { value: f.name || '', placeholder: 'napr. Kuracie rizoto', onchange: async (ev) => { f.name = ev.target.value.trim() || 'Uvarené jedlo'; await save(false); } })),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Ako zadať výživové hodnoty' },
      h('button', { type: 'button', class: 'seg-btn' + (manual ? '' : ' on'), 'aria-pressed': String(!manual), onclick: async () => { if (manual) { f.recipe.manual = false; await save(); } } }, 'Zo surovín'),
      h('button', { type: 'button', class: 'seg-btn' + (manual ? ' on' : ''), 'aria-pressed': String(manual), onclick: async () => {
        if (manual) return;
        // Predvyplň tým, čo doteraz vyšlo zo surovín – dá sa prepísať.
        if (!f.recipe.manualPer100 && c.weight) f.recipe.manualPer100 = Object.fromEntries(NKEYS.map((k) => [k, c.per100[k] == null ? null : Number(c.per100[k].toFixed(k === 'kcal' ? 0 : k === 'salt' ? 2 : 1))]));
        f.recipe.manual = true; await save();
      } }, 'Ručne na 100 g')),
  );
  if (manual) return h('div', {}, nameCard, manualCard(f, save), actionsCard(f));

  return h('div', {},
    nameCard,
    h('section', { class: 'card form' },
      h('h2', {}, 'Suroviny'),
      f.recipe.items.length ? f.recipe.items.map((it, i) => {
        const food = byId[it.foodId];
        return h('div', { class: 'portion-row' },
          h('span', { class: 'grow' }, food && !food.deleted ? food.name : '(zmazaná potravina)',
            it.grams > 0 && food ? h('span', { class: 'small muted block' }, `${r0(((food.per100.kcal || 0) * it.grams) / 100)} kcal`) : h('span', { class: 'small warn-text block' }, 'zadaj gramy')),
          numIn(it.grams, 'Gramy suroviny', async (v) => { it.grams = v; await save(); }, 10000),
          h('span', { class: 'small' }, food?.basis === 'ml' ? 'ml' : 'g'),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Odstrániť surovinu', onclick: async () => { f.recipe.items.splice(i, 1); await save(); } }, '×'));
      }) : h('p', { class: 'muted' }, 'Pridaj suroviny, z ktorých si varila.'),
      search, list,
      h('a', { class: 'btn secondary small-btn', href: '#potravina?back=' + encodeURIComponent('recept?id=' + f.id) }, '+ Nová surovina z obalu'),
      h('p', { class: 'small muted' }, 'Suroviny zadávaj v surovom stave (tak, ako sú na obale). Nezabudni na olej či maslo. Tekutiny v ml sa počítajú ako g.'),
    ),
    h('section', { class: 'card form' },
      h('h2', {}, 'Hotové jedlo'),
      h('label', {}, 'Hmotnosť hotového jedla (g)',
        numIn(f.recipe.cookedWeight, 'Hmotnosť hotového jedla', async (v) => { f.recipe.cookedWeight = v; await save(); }, 50000),
        h('span', { class: 'small muted block' }, `Odváž hrniec s jedlom a odčítaj prázdny hrniec. Ak nevyplníš, použije sa súčet surovín (${r0(c.rawWeight)} g).`)),
      h('label', {}, 'Počet porcií (nepovinné)',
        numIn(f.recipe.servings, 'Počet porcií', async (v) => { f.recipe.servings = v; await save(); }, 100)),
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Výsledok'),
      missingGrams ? h('p', { class: 'warn-text small' }, 'Niektorým surovinám chýbajú gramy – nezapočítajú sa.') : null,
      c.weight ? [
        h('p', { class: 'small muted' }, `Celé jedlo: ${r0(c.weight)} g · ${r0(c.total.kcal || 0)} kcal · B ${r1(c.total.protein || 0)} g`),
        h('h3', {}, 'Na 100 g'),
        h('div', { class: 'nut-grid' }, NUTRIENTS.filter((n) => c.per100[n.key] != null).map((n) =>
          h('div', {}, h('span', { class: 'small muted' }, n.label.replace('– z toho ', '')), h('strong', {}, `${fmtNum(c.per100[n.key], n.digits)} ${n.unit}`)))),
        c.portion ? [h('h3', {}, `1 porcia (${r0(c.portion)} g)`),
          h('p', {}, `${r0((c.per100.kcal * c.portion) / 100)} kcal · B ${r1((c.per100.protein * c.portion) / 100)} g · S ${r1((c.per100.carbs * c.portion) / 100)} g · T ${r1((c.per100.fat * c.portion) / 100)} g`)] : null,
      ] : h('p', { class: 'muted' }, 'Pridaj suroviny s gramami.'),
      h('span', { class: 'src unverified' }, 'Odhad: počíta sa so zmenou hmotnosti varením (voda), nie s úbytkom živín.'),
    ),
    actionsCard(f),
  );
}

function actionsCard(f) {
  return h('section', { class: 'card' }, h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#potraviny' }, 'Hotovo'),
      h('a', { class: 'btn secondary', href: '#jedlo?food=' + encodeURIComponent(f.id) + '&date=' + todayISO() }, 'Zapísať, že som jedla'),
      h('button', { class: 'btn secondary', onclick: async () => {
        const copy = structuredClone(f);
        Object.assign(copy, { id: db.newId(), name: f.name + ' (kópia)', createdAt: new Date().toISOString() });
        copy.recipe.cookedWeight = null;
        await saveRecipe(copy); toast('Skopírované – uprav suroviny a hmotnosť.'); location.hash = 'recept?id=' + encodeURIComponent(copy.id);
      } }, 'Varím znova (kópia)'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm(`Zmazať „${f.name}“? Už zapísané jedlá ostanú.`)) return;
        f.deleted = true; await db.put('foods', f); location.hash = 'potraviny';
      } }, 'Zmazať'),
    ));
}

// Ručne zadané hodnoty na 100 g (napr. vypočítané v inej appke alebo z receptu).
function manualCard(f, save) {
  const m = (f.recipe.manualPer100 ||= {});
  const msg = h('p', { class: 'small' });
  const check = () => {
    const req = ['kcal', 'fat', 'carbs', 'protein'];
    if (req.some((k) => m[k] == null)) { msg.className = 'small warn-text'; msg.textContent = 'Vyplň aspoň energiu, tuky, sacharidy a bielkoviny.'; return; }
    const v = validate(m, 'g');
    msg.className = 'small ' + (v.hard || v.soft ? 'warn-text' : 'muted');
    msg.textContent = v.hard || v.soft || `Z makroživín vychádza ${r0(kcalFromMacros(m))} kcal na 100 g.`;
  };
  const field = (n) => h('label', {}, `${n.label} (${n.unit})${n.optional ? ' – nepovinné' : ''}`,
    h('input', { class: 'num', type: 'text', inputmode: 'decimal', value: m[n.key] != null ? String(m[n.key]).replace('.', ',') : '',
      onchange: async (ev) => {
        const v = parseNum(ev.target.value);
        if (Number.isNaN(v) || (v !== null && (v < 0 || v > n.max))) { ev.target.value = m[n.key] != null ? String(m[n.key]).replace('.', ',') : ''; return toast(`Hodnota musí byť 0–${n.max} ${n.unit}.`); }
        const prev = m[n.key]; m[n.key] = v;
        if (validate({ ...m, kcal: m.kcal ?? 0 }, 'g').hard && v !== null) { const err = validate({ ...m, kcal: m.kcal ?? 0 }, 'g').hard; m[n.key] = prev; ev.target.value = prev != null ? String(prev).replace('.', ',') : ''; return toast(err); }
        await save(false); check();
      } }));
  setTimeout(check, 0);
  return h('div', {},
    h('section', { class: 'card form' },
      h('h2', {}, 'Hodnoty na 100 g'),
      h('p', { class: 'small muted' }, 'Zadaj hodnoty, ktoré si vypočítala sama (na 100 g hotového jedla). Suroviny sa vtedy nepočítajú.'),
      NUTRIENTS.map(field),
      msg,
    ),
    h('section', { class: 'card form' },
      h('h2', {}, 'Porcia (nepovinné)'),
      h('label', {}, 'Hmotnosť jednej porcie (g)',
        h('input', { class: 'num', type: 'text', inputmode: 'decimal', value: f.recipe.portionGrams != null ? String(f.recipe.portionGrams).replace('.', ',') : '',
          onchange: async (ev) => {
            const v = parseNum(ev.target.value);
            if (Number.isNaN(v) || (v !== null && (v <= 0 || v > 5000))) { ev.target.value = f.recipe.portionGrams ?? ''; return toast('Skontroluj hodnotu.'); }
            f.recipe.portionGrams = v; await save(false);
          } }),
        h('span', { class: 'small muted block' }, 'Pri zapisovaní sa potom ponúkne „1 porcia“.')),
    ),
  );
}

async function recentFoodIds(limit = 15) {
  const log = (await db.getAll('foodLog')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const seen = [];
  for (const e of log) if (e.foodId && !seen.includes(e.foodId)) { seen.push(e.foodId); if (seen.length >= limit) break; }
  return seen;
}

function entryFrom(food, amount, extra) {
  return { ...extra, foodId: food.id, name: food.name + (brandOf(food) ? ` (${brandOf(food)})` : ''), unit: unitOf(food), grams: amount, ...scale(food.per100, amount) };
}

// ---------- Hlavná obrazovka Výživa ----------
export async function renderNutrition() {
  const q = hashParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : todayISO();
  const P = await getParams();
  const entries = await db.byDateRange('foodLog', date, date);
  const tot = sumEntries(entries);
  const goals = await dailyGoals(date);
  const g = Object.fromEntries(goals.map((x) => [x.key, x]));
  const journal = (await db.get('journal', date)) || { id: date, date };
  const plans = (await db.getAll('mealPlan')).sort((a, b) => a.name.localeCompare(b.name, 'sk'));
  // Bielkoviny v jednom jedle (Schoenfeld & Aragon 2018: 0,4 g/kg/jedlo).
  const mealTarget = g.protein.goal ? Math.round((g.protein.goal / P.proteinGPerKg.value) * P.proteinMealGPerKg.value) : null;

  const addWater = async (l) => {
    journal.waterL = Math.max(0, Math.round(((Number(journal.waterL) || 0) + l) * 100) / 100);
    await db.put('journal', journal); rerender();
  };

  // Podiel makroživín na energii (len z jedla so zadanou energiou).
  const eFromMacros = kcalFromMacros(tot);
  const pct = (kcal) => (eFromMacros > 0 ? Math.round((kcal / eFromMacros) * 100) : null);
  const rangeRow = (label, value, lo, hi, src) => {
    if (value == null) return null;
    const inRange = value >= lo && value <= hi;
    const near = !inRange && (value >= lo - 5 && value <= hi + 5);
    const lvl = inRange ? 'good' : 'mid';
    return h('div', { class: 'range-row ' + lvl },
      h('span', {}, label), h('strong', {}, `${value} %`), h('span', { class: 'small muted' }, `cieľ ${lo}–${hi} %`));
  };

  const dateNav = h('div', { class: 'cal-head' },
    h('a', { class: 'cal-nav', href: '#vyziva?date=' + isoAddDays(date, -1), 'aria-label': 'Predchádzajúci deň' }, '‹'),
    h('h2', {}, date === todayISO() ? 'Dnes' : fmtDate(date)),
    h('a', { class: 'cal-nav', href: '#vyziva?date=' + isoAddDays(date, 1), 'aria-label': 'Nasledujúci deň' }, '›'),
  );

  return h('div', {},
    h('section', { class: 'card' },
      dateNav,
      energyRing({ ...g.kcal, value: tot.kcal }),
      h('div', { class: 'compact' },
      progressRow({ ...g.protein, value: tot.protein }),
      progressRow({ ...g.fiber, value: tot.fiber }),
      progressRow({ ...g.salt, value: tot.salt || 0 }),
      progressRow({ ...g.satFat, value: tot.satFat || 0 }),
      progressRow({ ...g.water, value: Number(journal.waterL) || 0 })),
      h('div', { class: 'row water-btns' },
        h('span', { class: 'small' }, 'Voda:'),
        [0.25, 0.5].map((l) => h('button', { class: 'btn secondary small-btn', onclick: () => addWater(l) }, `+${fmtNum(l)} l`)),
        h('button', { class: 'btn secondary small-btn', 'aria-label': 'Uber 0,25 l', onclick: () => addWater(-0.25) }, '−'),
      ),
      eFromMacros > 0 ? h('div', { class: 'ranges' },
        h('p', { class: 'small muted' }, 'Podiel na energii:'),
        rangeRow('Sacharidy', pct(4 * tot.carbs), P.carbPctMin.value, P.carbPctMax.value),
        rangeRow('Tuky', pct(9 * tot.fat), P.fatPctMin.value, P.fatPctMax.value),
        h('div', { class: 'range-row' }, h('span', {}, 'Bielkoviny'), h('strong', {}, `${pct(4 * tot.protein)} %`), h('span', { class: 'small muted' }, `${r1(tot.protein)} g`)),
        sourceRef('efsa2017'),
      ) : null,

    ),
    ...(await (async () => {
      // Pre prázdne jedlo nájdi posledný deň (max. 7 dní späť), keď si ho mala – na „Zopakovať“.
      const prevLog = await db.byDateRange('foodLog', isoAddDays(date, -7), isoAddDays(date, -1));
      return MEALS.map(([key, label]) => {
      const list = entries.filter((e) => e.meal === key);
      const sub = sumEntries(list);
      const prevDay = !list.length ? prevLog.filter((e) => e.meal === key).map((e) => e.date).sort().pop() : null;
      const prev = prevDay ? prevLog.filter((e) => e.meal === key && e.date === prevDay) : [];
      const repeat = prev.length ? h('button', { class: 'btn secondary small-btn', onclick: async () => {
        for (const e of prev) {
          const { id, date: _d, createdAt, updatedAt, ...rest } = e;
          await db.put('foodLog', { ...rest, id: db.newId(), date, createdAt: new Date().toISOString() });
        }
        toast(`Pridané: ${prev.length} ${plural(prev.length, 'položka', 'položky', 'položiek')}.`); rerender();
      } }, `↻ ${prevDay === isoAddDays(date, -1) ? 'Ako včera' : 'Ako ' + fmtDate(prevDay)} · ${r0(sumEntries(prev).kcal)} kcal`) : null;
      return h('section', { class: 'card' },
        h('div', { class: 'ex-head' }, h('h3', {}, label), list.length ? h('span', { class: 'meal-sum' },
          h('span', { class: 'small muted' }, `${r0(sub.kcal)} kcal`),
          mealTarget && MAIN_MEALS.includes(key)
            ? h('span', { class: 'pchip' + (sub.protein >= mealTarget ? ' ok' : ''), title: `Cieľ bielkovín v jedle: ${mealTarget} g` },
                sub.protein >= mealTarget ? `B ${r0(sub.protein)} g ✓` : `B ${r0(sub.protein)} / ${mealTarget} g`)
            : h('span', { class: 'small muted' }, `B ${r1(sub.protein)} g`)) : null),
        list.map((e) => h('a', { class: 'list-item edit-row', href: '#zaznam?id=' + encodeURIComponent(e.id) },
          h('div', { class: 'edit-row-text' },
            h('span', {}, e.name),
            h('span', { class: 'small muted' }, `${r0(e.grams)} ${e.unit || 'g'} · ${r0(e.kcal)} kcal · B ${r1(e.protein)} · S ${r1(e.carbs)} · T ${r1(e.fat)}`)),
          h('span', { class: 'edit-btn' }, '›'))),
        h('div', { class: 'row' }, h('a', { class: 'btn secondary small-btn', href: `#jedlo?date=${date}&meal=${key}` }, '+ Pridať'), repeat),
      );
      });
    })()),
    h('section', { class: 'card' },
      h('h3', {}, 'Jedálniček'),
      plans.length ? h('div', { class: 'row' },
        h('select', { id: 'plan-pick', class: 'inline-select', 'aria-label': 'Vyber jedálniček' }, plans.map((p) => h('option', { value: p.id }, p.name))),
        h('button', { class: 'btn secondary small-btn', onclick: async () => {
          const p = plans.find((x) => x.id === document.getElementById('plan-pick').value);
          if (!p) return;
          const items = MEALS.flatMap(([m]) => (p.meals?.[m] || []).map((it) => ({ ...it, meal: m })));
          if (!items.length) return toast('Jedálniček je prázdny.');
          if (!confirm(`Vložiť ${items.length} ${plural(items.length, 'položku', 'položky', 'položiek')} z „${p.name}“ do ${fmtDate(date)}? Potom ich môžeš upraviť podľa toho, čo si naozaj zjedla.`)) return;
          let n = 0;
          for (const it of items) {
            const f = await getFood(it.foodId);
            if (!f || f.deleted) continue;
            await db.put('foodLog', entryFrom(f, it.grams, { id: db.newId(), date, meal: it.meal, createdAt: new Date().toISOString() }));
            n++;
          }
          toast(`Vložené: ${n} ${plural(n, 'položka', 'položky', 'položiek')}.`); rerender();
        } }, 'Vložiť do dňa'),
      ) : h('p', { class: 'muted small' }, 'Zatiaľ nemáš jedálniček.'),
      h('div', { class: 'row' },
        h('a', { class: 'btn secondary small-btn', href: '#jedalnicky' }, 'Jedálničky'),
        h('a', { class: 'btn secondary small-btn', href: '#potraviny' }, 'Moje potraviny'),
        h('a', { class: 'btn secondary small-btn', href: '#profil' }, 'Profil a ciele'),
      ),
    ),
  );
}

// ---------- Pridanie jedla do dňa ----------
export async function renderAddFood() {
  const q = hashParams();
  const date = q.get('date') || todayISO();
  const meal = MEAL_LABEL[q.get('meal')] ? q.get('meal') : 'ine';
  const target = q.get('plan'); // pridávanie do jedálnička
  const all = await foods();
  const recent = await recentFoodIds();
  const byId = Object.fromEntries(all.map((f) => [f.id, f]));
  let chosen = q.get('food') ? byId[q.get('food')] : null;

  const wrap = h('div', {});

  const drawPick = () => {
    const search = h('input', { type: 'search', placeholder: 'Hľadať potravinu…', 'aria-label': 'Hľadať potravinu' });
    const list = h('div', { class: 'pick-list' });
    const draw = () => {
      const s = norm(search.value.trim());
      const item = (f) => h('button', { type: 'button', class: 'pick-item', onclick: () => { chosen = f; drawAmount(); } },
        ...foodTitle(f),
        h('span', { class: 'small muted' }, `${r0(f.per100.kcal)} kcal / 100 ${unitOf(f)}`));
      const head = (t) => h('div', { class: 'pick-h' }, t);
      if (s) {
        const items = all.filter((f) => norm(f.name + ' ' + (f.brand || '') + ' ' + (f.cat || '')).includes(s))
          .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
        list.replaceChildren(...(items.length ? items.slice(0, 100).map(item) : [h('p', { class: 'muted pad' }, 'Nič sa nenašlo.')]));
        return;
      }
      const favs = all.filter((f) => f.fav).sort((a, b) => a.name.localeCompare(b.name, 'sk'));
      const rec = recent.map((id) => byId[id]).filter((f) => f && !f.fav);
      const rest = all.filter((f) => !f.fav && !recent.includes(f.id) && f.ext !== 'nd').sort((a, b) => a.name.localeCompare(b.name, 'sk'));
      if (!all.length) { list.replaceChildren(emptyState('🥣', 'Zatiaľ nemáš žiadne potraviny. Pridaj vlastnú nižšie alebo si v Moje potraviny načítaj Rohlík či NutriDatabázi.')); return; }
      list.replaceChildren(...[
        favs.length ? [head('★ Obľúbené'), ...favs.map(item)] : [],
        rec.length ? [head('Naposledy'), ...rec.map(item)] : [],
        rest.length ? [head('Všetky · NutriDatabáze nájdeš hľadaním'), ...rest.slice(0, 60).map(item)] : [],
      ].flat());
    };
    search.addEventListener('input', draw);
    draw();
    const back = encodeURIComponent(location.hash.slice(1));
    wrap.replaceChildren(h('section', { class: 'card form' },
      h('h2', {}, target ? 'Pridať do jedálnička' : `${MEAL_LABEL[meal]} · ${fmtDate(date)}`),
      search,
      list,
      h('div', { class: 'row' },
        h('a', { class: 'btn secondary', href: '#potravina?back=' + back }, '+ Nová potravina z obalu'),
        h('button', { class: 'btn secondary', onclick: newRecipe }, '+ Uvarené jedlo')),
    ));
    setTimeout(() => search.focus(), 50);
  };

  const drawAmount = () => {
    const f = chosen;
    const u = unitOf(f);
    const amount = h('input', { type: 'text', inputmode: 'decimal', class: 'big-input', value: '', 'aria-label': `Množstvo v ${u}` });
    const preview = h('div', { class: 'preview' });
    const upd = () => {
      const a = parseNum(amount.value);
      if (!(a > 0)) { preview.replaceChildren(h('p', { class: 'muted small' }, 'Zadaj množstvo.')); return; }
      const v = scale(f.per100, a);
      preview.replaceChildren(h('div', { class: 'nut-grid' }, NUTRIENTS.filter((n) => v[n.key] != null).map((n) =>
        h('div', {}, h('span', { class: 'small muted' }, n.label.replace('– z toho ', '')), h('strong', {}, `${fmtNum(v[n.key], n.digits)} ${n.unit}`)))));
    };
    amount.addEventListener('input', upd);
    const mealSel = h('select', {}, MEALS.map(([k, l]) => h('option', { value: k, selected: k === meal }, l)));
    const portions = (f.portions || []).map((p) => h('button', { type: 'button', class: 'btn secondary small-btn', onclick: () => { amount.value = String(p.grams).replace('.', ','); upd(); } }, `${p.name} (${r0(p.grams)} ${u})`));
    const star = h('button', { type: 'button', class: 'star' + (f.fav ? ' on' : ''), 'aria-pressed': f.fav ? 'true' : 'false',
      'aria-label': f.fav ? 'Odobrať z obľúbených' : 'Pridať do obľúbených', onclick: async () => {
        f.fav = !f.fav; await db.put('foods', f);
        star.classList.toggle('on', f.fav); star.setAttribute('aria-pressed', f.fav ? 'true' : 'false'); star.textContent = f.fav ? '★' : '☆';
        toast(f.fav ? 'Pridané do obľúbených.' : 'Odobrané z obľúbených.');
      } }, f.fav ? '★' : '☆');
    wrap.replaceChildren(h('section', { class: 'card form' },
      h('div', { class: 'ex-head' }, h('h2', {}, f.name), star),
      ...foodTitle(f).slice(1),
      h('p', { class: 'small muted' }, `${r0(f.per100.kcal)} kcal · B ${r1(f.per100.protein)} · S ${r1(f.per100.carbs)} · T ${r1(f.per100.fat)} na 100 ${u}`),
      h('label', {}, `Množstvo (${u})`, amount),
      portions.length ? h('div', { class: 'row' }, portions) : null,
      h('label', {}, 'Jedlo', mealSel),
      preview,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => saveWithMeal(mealSel.value) }, 'Uložiť'),
        h('button', { class: 'btn secondary', onclick: () => { chosen = null; drawPick(); } }, 'Iná potravina'),
      ),
    ));
    async function saveWithMeal(m) {
      const a = parseNum(amount.value);
      if (!(a > 0 && a <= 5000)) return toast(`Zadaj množstvo v ${u} (1–5000).`);
      if (target) {
        const p = await db.get('mealPlan', target);
        p.meals ||= {};
        (p.meals[m] ||= []).push({ foodId: f.id, grams: a });
        await db.put('mealPlan', p);
        toast('Pridané do jedálnička.');
        location.hash = 'jedalnicek?id=' + encodeURIComponent(target);
      } else {
        await db.put('foodLog', entryFrom(f, a, { id: db.newId(), date, meal: m, createdAt: new Date().toISOString() }));
        toast('Zapísané.');
        location.hash = 'vyziva?date=' + date;
      }
    }
    upd();
    setTimeout(() => amount.focus(), 50);
  };

  chosen ? drawAmount() : drawPick();
  return wrap;
}

// ---------- Úprava záznamu ----------
export async function renderEntry() {
  const e = await db.get('foodLog', hashParams().get('id'));
  if (!e) return h('section', { class: 'card' }, h('p', {}, 'Záznam sa nenašiel.'));
  const f = e.foodId ? await getFood(e.foodId) : null;
  const u = e.unit || 'g';
  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const a = parseNum(fd.get('grams'));
    if (!(a > 0 && a <= 5000)) return toast(`Zadaj množstvo v ${u} (1–5000).`);
    const date = String(fd.get('date'));
    if (!date) return toast('Zadaj dátum.');
    // Prepočet z pôvodných hodnôt záznamu (ak sa potravina medzitým zmenila, záznam ostane podľa obalu v čase zápisu).
    const per100 = Object.fromEntries(NKEYS.map((k) => [k, e[k] == null ? null : (e[k] / e.grams) * 100]));
    Object.assign(e, scale(per100, a), { grams: a, meal: fd.get('meal'), date, updatedAt: new Date().toISOString() });
    await db.put('foodLog', e);
    toast('Zmeny uložené.');
    location.hash = 'vyziva?date=' + date;
  } },
    h('h2', {}, e.name),
    h('label', {}, `Množstvo (${u})`, h('input', { name: 'grams', type: 'text', inputmode: 'decimal', value: String(e.grams).replace('.', ',') })),
    h('label', {}, 'Jedlo', h('select', { name: 'meal' }, MEALS.map(([k, l]) => h('option', { value: k, selected: k === e.meal }, l)))),
    h('label', {}, 'Dátum', h('input', { name: 'date', type: 'date', value: e.date })),
    h('p', { class: 'small muted' }, `${r0(e.kcal)} kcal · B ${r1(e.protein)} g · S ${r1(e.carbs)} g · T ${r1(e.fat)} g` + (e.fiber ? ` · vláknina ${r1(e.fiber)} g` : '')),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, 'Uložiť zmeny'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Zmazať tento záznam?')) return;
        await db.del('foodLog', e.id); toast('Zmazané.'); location.hash = 'vyziva?date=' + e.date;
      } }, 'Zmazať'),
    ),
    f && !f.deleted ? h('a', { class: 'small', href: '#potravina?id=' + encodeURIComponent(f.id) }, 'Upraviť potravinu') : null,
  );
  return form;
}

// ---------- Potraviny ----------
export async function newRecipe() {
  const f = { id: db.newId(), name: 'Uvarené jedlo', recipe: { items: [], cookedWeight: null, servings: null }, per100: {}, basis: 'g', portions: [], createdAt: new Date().toISOString() };
  await db.put('foods', f);
  location.hash = 'recept?id=' + encodeURIComponent(f.id);
}

export async function renderFoods() {
  const dbFoods = (await db.getAll('foods')).filter((f) => !f.deleted).sort((a, b) => a.name.localeCompare(b.name, 'sk'));
  const own = dbFoods.filter((f) => !f.ext);
  const nd = dbFoods.filter((f) => f.ext === 'nd');
  const rohlik = dbFoods.filter((f) => f.ext === 'rohlik');
  const list = h('div', {});
  const search = h('input', { type: 'search', placeholder: 'Hľadať…', 'aria-label': 'Hľadať potravinu' });
  let tab = hashParams().get('tab') || (own.length && !nd.length ? 'moje' : 'nd');
  const tabs = h('div', { class: 'seg' });
  const TABS = [['moje', `Moje (${own.length})`], ...(rohlik.length ? [['rohlik', `Rohlík (${rohlik.length})`]] : []), ['nd', `NutriDatabáze (${nd.length})`]];
  const drawTabs = () => tabs.replaceChildren(...TABS.map(([k, l]) =>
    h('button', { type: 'button', class: 'seg-btn' + (tab === k ? ' on' : ''), 'aria-pressed': tab === k ? 'true' : 'false', onclick: () => { tab = k; drawTabs(); draw(); } }, l)));
  const row = (f) => h('a', { class: 'list-item edit-row', href: (f.recipe ? '#recept?id=' : '#potravina?id=') + encodeURIComponent(f.id) },
    h('div', { class: 'edit-row-text' }, ...foodTitle(f),
      h('span', { class: 'small muted' }, `na 100 ${unitOf(f)}: ${r0(f.per100.kcal)} kcal · B ${r1(f.per100.protein)} · S ${r1(f.per100.carbs)} · T ${r1(f.per100.fat)}`)),
    h('span', { class: 'edit-btn' }, '›'));
  const draw = () => {
    const s = norm(search.value.trim());
    const src = tab === 'moje' ? own : tab === 'rohlik' ? rohlik : nd;
    if (tab === 'nd' && !nd.length) { list.replaceChildren(ndImportCard()); return; }
    let items = src.filter((f) => !s || norm(f.name + ' ' + (f.brand || '') + ' ' + (f.cat || '')).includes(s));
    if (!items.length) { list.replaceChildren(tab === 'moje' && !own.length ? emptyState('🥣', 'Zatiaľ žiadne vlastné potraviny. Pridáš ich cez + hore.') : h('p', { class: 'muted' }, 'Nič sa nenašlo.')); return; }
    const total = items.length;
    if (tab !== 'moje' && !s) items = items.slice(0, 50);
    if (tab === 'rohlik') { list.replaceChildren(...[...items.map(row), total > items.length ? h('p', { class: 'small muted' }, `Zobrazených ${items.length} z ${total} – hľadaj podľa názvu.`) : null].filter(Boolean)); return; }
    if (tab === 'nd') { list.replaceChildren(...[...items.map(row), total > items.length ? h('p', { class: 'small muted' }, `Zobrazených ${items.length} z ${total} – hľadaj podľa názvu.`) : null, ndImportCard(nd)].filter(Boolean)); return; }
    list.replaceChildren(...items.map(row));
  };
  search.addEventListener('input', draw);
  drawTabs(); draw();
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFoodsFile });
  setHeaderAction([
    { label: 'Nová potravina z obalu', href: '#potravina' },
    { label: 'Uvarené jedlo (recept)', onclick: newRecipe },
    { label: 'Načítať zo súboru (napr. Rohlík)', onclick: () => fileIn.click() },
  ]);
  return h('div', {},
    fileIn,
    h('section', { class: 'card form' }, tabs, search, list),
  );
}

// Súbor s potravinami (napr. z obchodu): { format: 'fitness-app-foods', foods: [{ id, name, per100, source, ean }] }.
// Pridá/aktualizuje podľa id, nič nemaže. Hodnoty skontroluje rovnako ako ručné zadanie.
async function importFoodsFile(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.format !== 'fitness-app-foods' || !Array.isArray(data.foods)) throw new Error('Toto nie je súbor s potravinami.');
    const ext = data.store === 'rohlik' ? 'rohlik' : undefined;
    const ok = [], bad = [];
    for (const x of data.foods) {
      if (!x?.id || !String(x.name || '').trim() || typeof x.per100 !== 'object') continue;
      const per100 = {};
      for (const n of NUTRIENTS) {
        const v = x.per100[n.key];
        per100[n.key] = v == null || v === '' ? null : Number(v);
        if (per100[n.key] != null && !(per100[n.key] >= 0 && per100[n.key] <= n.max)) per100[n.key] = NaN;
      }
      const basis = x.basis === 'ml' ? 'ml' : 'g';
      const missing = NUTRIENTS.some((n) => !n.optional && per100[n.key] == null) || Object.values(per100).some(Number.isNaN);
      if (missing || validate(per100, basis).hard) { bad.push(x.name); continue; }
      ok.push({ id: 'file-' + String(x.id).slice(0, 60), ext, name: String(x.name).trim().slice(0, 120), brand: String(x.brand || '').trim(),
        source: String(x.source || '').trim(), ean: x.ean ? String(x.ean).trim() : undefined, basis, per100,
        portions: (Array.isArray(x.portions) ? x.portions : []).filter((q) => q && String(q.name || '').trim() && Number(q.grams) > 0 && Number(q.grams) <= 5000)
          .map((q) => ({ name: String(q.name).trim().slice(0, 40), grams: Number(q.grams) })).slice(0, 5),
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    }
    if (!ok.length) throw new Error('V súbore nie sú žiadne použiteľné potraviny.' + (bad.length ? ` Vynechané: ${bad.join(', ')}` : ''));
    const existing = new Map((await db.getAll('foods')).map((f) => [f.id, f]));
    const upd = ok.filter((f) => existing.has(f.id)).length;
    if (!confirm(`Pridať ${ok.length - upd} ${plural(ok.length - upd, 'potravinu', 'potraviny', 'potravín')}${upd ? ` a aktualizovať ${upd}` : ''}?`
      + (bad.length ? `\n\nVynechané (chýbajú alebo nesedia hodnoty): ${bad.join(', ')}` : '') + '\n\n' + ok.map((f) => '• ' + f.name).join('\n'))) return;
    for (const f of ok) {
      const old = existing.get(f.id);
      if (old) {
        f.createdAt = old.createdAt; if (old.fav) f.fav = true;
        // Vlastné porcie ostanú; porcie zo súboru sa doplnia, ak ešte nie sú.
        const mine = old.portions || [];
        f.portions = [...mine, ...f.portions.filter((q) => !mine.some((m) => m.name === q.name))];
      }
      await db.put('foods', f);
    }
    toast('Potraviny načítané.');
    location.hash = 'potraviny?tab=' + (ext || 'moje'); rerender();
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Súbor sa nedá prečítať.' : e.message);
  }
}

function ndImportCard(nd = []) {
  const input = h('input', { type: 'file', accept: '.xlsx,.csv,.txt', hidden: true, onchange: async (ev) => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    try {
      toast('Načítavam…');
      const { foods } = await inspectNdFile(file);
      const sample = foods.slice(0, 3).map((f) => `• ${f.name}: ${f.per100.kcal} kcal, B ${fmtNum(f.per100.protein, 1)} g, S ${fmtNum(f.per100.carbs, 1)} g, T ${fmtNum(f.per100.fat, 1)} g`).join('\n');
      if (!confirm(`Nájdených ${foods.length} potravín. Ukážka (skontroluj oproti webu NutriDatabáze):\n\n${sample}\n\nUložiť do tohto zariadenia?`)) return;
      await saveNdFoods(foods, file.name);
      toast(`Načítaných ${foods.length} potravín.`);
      location.hash = 'potraviny?tab=nd';
      rerender();
    } catch (e) {
      console.error(e);
      toast(e.message);
    }
  } });
  return h('div', { class: 'nd-card' },
    h('h3', {}, nd.length ? 'Aktualizovať NutriDatabázi' : 'Česká NutriDatabáze'),
    nd.length ? h('p', { class: 'small muted' }, `Načítané zo súboru ${nd[0].ndVersion || ''} (${new Date(nd[0].importedAt).toLocaleDateString('sk-SK')}).`) : [
      h('p', { class: 'small' }, 'Databázu nemôže appka obsahovať priamo – licencia NutriDatabaze.cz zakazuje dáta ďalej šíriť. Môžeš si ich však načítať sama, uložia sa len do tohto zariadenia:'),
      h('ol', { class: 'small' },
        h('li', {}, 'Zaregistruj sa zadarmo na nutridatabaze.cz.'),
        h('li', {}, 'V časti „Data ke stažení“ stiahni exportný súbor.'),
        h('li', {}, 'Tu ťukni „Načítať súbor“ a vyber ho (v iPhone zo Súborov).')),
    ],
    h('button', { class: 'btn secondary', onclick: () => input.click() }, 'Načítať súbor z NutriDatabáze'),
    input,
    h('p', { class: 'small muted' }, 'Zdroj: ©NutriDatabaze.cz, Ústav zemědělské ekonomiky a informací. Dáta sa nezdieľajú – ale sú v tvojej zálohe, tú preto nikomu neposielaj.'),
  );
}

export async function renderFoodForm() {
  const q = hashParams();
  const id = q.get('id');
  const back = q.get('back');
  const f = (id && (await db.get('foods', id))) || { id: db.newId(), per100: {}, basis: 'g', portions: [] };
  if (f.recipe) { location.replace('#recept?id=' + encodeURIComponent(f.id)); return h('div'); }
  const isNew = !id;
  const portions = [...(f.portions || [])];
  const pWrap = h('div', {});
  const drawPortions = () => pWrap.replaceChildren(
    ...portions.map((p, i) => h('div', { class: 'portion-row' },
      h('input', { value: p.name, 'aria-label': 'Názov porcie', placeholder: 'napr. 1 kus', oninput: (ev) => { p.name = ev.target.value; } }),
      h('input', { class: 'num', value: p.grams != null ? String(p.grams).replace('.', ',') : '', inputmode: 'decimal', 'aria-label': 'Gramy porcie', placeholder: 'g', oninput: (ev) => { p.grams = parseNum(ev.target.value); } }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Odstrániť porciu', onclick: () => { portions.splice(i, 1); drawPortions(); } }, '×'))),
    h('button', { type: 'button', class: 'btn secondary small-btn', onclick: () => { portions.push({ name: '', grams: null }); drawPortions(); } }, '+ Porcia'),
  );
  drawPortions();

  const check = h('p', { class: 'small', 'aria-live': 'polite' });
  const form = h('form', { class: 'card form', onsubmit: async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const name = String(fd.get('name')).trim();
    if (!name) return toast('Zadaj názov.');
    const per100 = {};
    for (const n of NUTRIENTS) {
      const v = parseNum(fd.get(n.key));
      if (Number.isNaN(v) || (v !== null && (v < 0 || v > n.max))) return toast(`${n.label.replace('– z toho ', '')}: zadaj 0–${n.max} ${n.unit}.`);
      if (v === null && !n.optional) return toast(`Vyplň: ${n.label}.`);
      per100[n.key] = v;
    }
    const problems = validate(per100, fd.get('basis'));
    if (problems.hard) return toast(problems.hard);
    if (problems.soft && !confirm(problems.soft + '\n\nUložiť aj tak?')) return;
    const cleanPortions = portions.filter((p) => p.name?.trim() && p.grams > 0 && p.grams <= 5000).map((p) => ({ name: p.name.trim(), grams: p.grams }));
    Object.assign(f, { name, brand: String(fd.get('brand')).trim(), source: String(fd.get('source') || '').trim(), basis: fd.get('basis'), per100, portions: cleanPortions,
      updatedAt: new Date().toISOString(), createdAt: f.createdAt || new Date().toISOString() });
    await db.put('foods', f);
    await recomputeRecipesUsing(f.id);
    toast('Potravina uložená.');
    if (back) {
      const b = new URLSearchParams(back.split('?')[1] || '');
      b.set('food', f.id);
      location.hash = back.split('?')[0] + '?' + b.toString();
    } else location.hash = 'potraviny';
  } },
    h('h2', {}, isNew ? 'Nová potravina' : 'Upraviť potravinu'),
    h('label', {}, 'Názov *', h('input', { name: 'name', required: true, value: f.name || '' })),
    h('label', {}, 'Značka / obchod (nepovinné)', h('input', { name: 'brand', value: f.brand || '' })),
    h('label', {}, 'Zdroj hodnôt (nepovinné)', h('input', { name: 'source', value: f.source || '', placeholder: 'napr. obal, nutridatabaze.cz' })),
    h('label', {}, 'Hodnoty na obale sú na', h('select', { name: 'basis' },
      h('option', { value: 'g', selected: f.basis !== 'ml' }, '100 g'),
      h('option', { value: 'ml', selected: f.basis === 'ml' }, '100 ml'))),
    h('p', { class: 'small muted' }, 'Prepíš údaje z tabuľky výživových hodnôt v rovnakom poradí ako na obale. * = povinné.'),
    NUTRIENTS.map((n) => h('label', { class: n.key === 'satFat' || n.key === 'sugars' ? 'sub' : '' }, `${n.label} (${n.unit})${n.optional ? '' : ' *'}`,
      h('input', { name: n.key, type: 'text', inputmode: 'decimal', autocomplete: 'off', value: f.per100[n.key] != null ? String(f.per100[n.key]).replace('.', ',') : '',
        oninput: () => liveCheck() }))),
    check,
    h('fieldset', {}, h('legend', {}, 'Porcie (nepovinné)'), h('p', { class: 'small muted' }, 'Napr. „1 kus“ = 60 g, „1 lyžica“ = 15 g – pri zápise ich potom ťukneš.'), pWrap),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, 'Uložiť'),
      !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm(`Zmazať „${f.name}“? Už zapísané jedlá ostanú.`)) return;
        f.deleted = true; await db.put('foods', f); toast('Zmazané.'); location.hash = 'potraviny';
      } }, 'Zmazať') : null,
    ),
    sourceRef('eu1169'),
  );
  function liveCheck() {
    const fd = new FormData(form);
    const p = Object.fromEntries(NUTRIENTS.map((n) => [n.key, parseNum(fd.get(n.key))]));
    if ([p.kcal, p.fat, p.carbs, p.protein].some((v) => v == null || Number.isNaN(v))) { check.textContent = ''; return; }
    const calc = kcalFromMacros(p);
    check.textContent = `Z makroživín vychádza ${r0(calc)} kcal (na obale ${r0(p.kcal)} kcal).`;
    check.className = 'small' + (Math.abs(calc - p.kcal) > Math.max(20, p.kcal * 0.15) ? ' warn-text' : ' muted');
  }
  setTimeout(liveCheck, 0);
  return form;
}

function validate(p, basis) {
  if (p.satFat != null && p.satFat > p.fat + 0.05) return { hard: 'Nasýtené mastné kyseliny nemôžu byť viac ako tuky.' };
  if (p.sugars != null && p.sugars > p.carbs + 0.5) return { hard: 'Cukry nemôžu byť viac ako sacharidy.' };
  const mass = (p.fat || 0) + (p.carbs || 0) + (p.protein || 0) + (p.fiber || 0) + (p.salt || 0);
  if (basis !== 'ml' && mass > 101) return { hard: `Tuky + sacharidy + bielkoviny + vláknina + soľ = ${r1(mass)} g na 100 g – to nie je možné. Skontroluj preklep.` };
  const calc = kcalFromMacros(p);
  if (Math.abs(calc - p.kcal) > Math.max(20, p.kcal * 0.15)) {
    return { soft: `Energia na obale (${r0(p.kcal)} kcal) sa výrazne líši od výpočtu z makroživín (${r0(calc)} kcal). Môže ísť o preklep, alebo potravina obsahuje napr. alkohol či sladidlá (polyoly).` };
  }
  return {};
}

// ---------- Jedálničky ----------
export async function renderMealPlans() {
  const list = (await db.getAll('mealPlan')).sort((a, b) => a.name.localeCompare(b.name, 'sk'));
  const all = Object.fromEntries((await allFoodsRaw()).map((f) => [f.id, f]));
  const kcalOf = (p) => MEALS.reduce((a, [m]) => a + (p.meals?.[m] || []).reduce((b, it) => b + ((all[it.foodId]?.per100.kcal || 0) * it.grams) / 100, 0), 0);
  return h('div', {},
    h('section', { class: 'card' },
      h('p', {}, 'Jedálniček je plán jedál na deň (napr. „Tréningový deň“, „Bežný deň“). Môžeš ho kedykoľvek meniť a jedným ťuknutím vložiť do dňa.'),
      h('button', { class: 'btn', onclick: async () => {
        const p = { id: db.newId(), name: 'Môj jedálniček', meals: {}, note: '', createdAt: new Date().toISOString() };
        await db.put('mealPlan', p); location.hash = 'jedalnicek?id=' + encodeURIComponent(p.id);
      } }, '+ Nový jedálniček'),
    ),
    h('section', { class: 'card' },
      list.length ? list.map((p) => h('a', { class: 'list-item edit-row', href: '#jedalnicek?id=' + encodeURIComponent(p.id) },
        h('div', { class: 'edit-row-text' }, h('strong', {}, p.name), h('span', { class: 'small muted' }, `${r0(kcalOf(p))} kcal`)),
        h('span', { class: 'edit-btn' }, 'Upraviť ›'))) : emptyState('📋', 'Zatiaľ nemáš jedálniček.'),
    ),
  );
}

export async function renderMealPlan() {
  const p = await db.get('mealPlan', hashParams().get('id'));
  if (!p) return h('section', { class: 'card' }, h('p', {}, 'Jedálniček sa nenašiel.'));
  p.meals ||= {};
  const all = Object.fromEntries((await allFoodsRaw()).map((f) => [f.id, f]));
  const save = async () => { p.updatedAt = new Date().toISOString(); await db.put('mealPlan', p); };
  const rows = MEALS.flatMap(([m]) => (p.meals[m] || []).map((it) => {
    const f = all[it.foodId];
    return f ? entryFrom(f, it.grams, {}) : null;
  })).filter(Boolean);
  const tot = sumEntries(rows);
  const goals = Object.fromEntries((await dailyGoals(todayISO())).map((x) => [x.key, x]));

  return h('div', {},
    h('section', { class: 'card form' },
      h('label', {}, 'Názov', h('input', { value: p.name, onchange: async (ev) => { p.name = ev.target.value.trim() || 'Jedálniček'; await save(); } })),
      h('label', {}, 'Poznámka', h('textarea', { rows: 2, onchange: async (ev) => { p.note = ev.target.value; await save(); } }, p.note || '')),
    ),
    h('section', { class: 'card' },
      h('h2', {}, 'Súčet za deň'),
      progressRow({ ...goals.kcal, value: tot.kcal }),
      progressRow({ ...goals.protein, value: tot.protein }),
      progressRow({ ...goals.fiber, value: tot.fiber }),
      h('p', { class: 'small muted' }, `Sacharidy ${r0(tot.carbs)} g · Tuky ${r0(tot.fat)} g`),
    ),
    MEALS.map(([m, label]) => h('section', { class: 'card' },
      h('h3', {}, label),
      (p.meals[m] || []).map((it, i) => {
        const f = all[it.foodId];
        const e = f ? entryFrom(f, it.grams, {}) : null;
        return h('div', { class: 'portion-row' },
          h('span', { class: 'grow' }, f ? f.name : '(zmazaná potravina)', e ? h('span', { class: 'small muted block' }, `${r0(e.kcal)} kcal · B ${r1(e.protein)} g`) : null),
          h('input', { class: 'num', value: String(it.grams).replace('.', ','), inputmode: 'decimal', 'aria-label': 'Množstvo',
            onchange: async (ev) => { const v = parseNum(ev.target.value); if (!(v > 0 && v <= 5000)) { ev.target.value = it.grams; return toast('Zadaj 1–5000.'); } it.grams = v; await save(); rerender(); } }),
          h('span', { class: 'small' }, unitOf(f)),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Odstrániť', onclick: async () => { p.meals[m].splice(i, 1); await save(); rerender(); } }, '×'));
      }),
      h('a', { class: 'btn secondary small-btn', href: `#jedlo?plan=${encodeURIComponent(p.id)}&meal=${m}` }, '+ Pridať'),
    )),
    h('section', { class: 'card' }, h('div', { class: 'row' },
      h('a', { class: 'btn', href: '#jedalnicky' }, 'Hotovo'),
      h('button', { class: 'btn secondary', onclick: async () => {
        const c = structuredClone(p); Object.assign(c, { id: db.newId(), name: p.name + ' (kópia)', createdAt: new Date().toISOString() });
        await db.put('mealPlan', c); location.hash = 'jedalnicek?id=' + encodeURIComponent(c.id);
      } }, 'Duplikovať'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm(`Zmazať jedálniček „${p.name}“?`)) return;
        await db.del('mealPlan', p.id); location.hash = 'jedalnicky';
      } }, 'Zmazať'),
    )),
  );
}
