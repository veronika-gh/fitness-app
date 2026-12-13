// Týždenný súhrn: tréningy, jedlo, spánok, voda, vitamíny a váha za jeden týždeň (po–ne).
import * as db from './db.js';
import { h, fmtDate, fmtNum, hashArg, todayISO } from './ui.js';
import { weekStart, isoAddDays, weeklyGoals, latestValue } from './goals.js';
import { getParams } from './params.js';
import { getSupplements, SLOTS, slotsOf, isTaken } from './supplements.js';

const dm = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d}. ${m}.`; };
const dni = (n) => (n === 1 ? '1 dňa' : `${n} dní`);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export async function weekSummary(anyDate) {
  const from = weekStart(anyDate), to = isoAddDays(from, 6);
  const today = todayISO();
  const last = to < today ? to : today; // počítaj len dni, ktoré už boli
  const days = []; for (let d = from; d <= last; d = isoAddDays(d, 1)) days.push(d);
  const P = await getParams();
  const [workouts, food, journal, goals] = await Promise.all([
    db.byDateRange('workouts', from, to), db.byDateRange('foodLog', from, to), db.byDateRange('journal', from, to), weeklyGoals(from)]);
  const done = workouts.filter((w) => w.done);
  const byDay = {}; for (const e of food) (byDay[e.date] ||= []).push(e);
  const foodDays = Object.keys(byDay);
  const kg = await latestValue('kg', to);
  const protGoal = kg ? P.proteinGPerKg.value * kg : null;
  const prot = foodDays.map((d) => byDay[d].reduce((a, e) => a + (Number(e.protein) || 0), 0));
  const sleep = journal.filter((j) => j.sleepH != null).map((j) => Number(j.sleepH));
  const water = journal.filter((j) => j.waterL != null).map((j) => Number(j.waterL));
  const supps = (await getSupplements()).filter((s) => s.active !== false);
  let suppTaken = 0, suppAll = 0;
  for (const d of days) {
    const t = journal.find((j) => j.date === d)?.supps || {};
    for (const s of supps) for (const slot of slotsOf(s)) { suppAll++; if (isTaken(t, s, slot)) suppTaken++; }
  }
  const prevKg = await latestValue('kg', isoAddDays(from, -1));
  return {
    from, to, days: days.length, done: done.length, planned: workouts.length,
    strength: goals.find((g) => g.key === 'strength'), cardio: goals.find((g) => g.key === 'cardio'),
    pelvic: new Set(done.filter((w) => w.type === 'panvove').map((w) => w.date)).size,
    foodDays: foodDays.length, kcal: avg(foodDays.map((d) => byDay[d].reduce((a, e) => a + (Number(e.kcal) || 0), 0))),
    prot: avg(prot), protGoal, protDaysOk: protGoal ? prot.filter((p) => p >= protGoal * 0.9).length : null,
    sleep: avg(sleep), sleepGoal: P.sleepH.value, sleepN: sleep.length,
    water: avg(water), waterGoal: P.waterL.value,
    suppPct: suppAll ? Math.round((suppTaken / suppAll) * 100) : null,
    kg, kgDelta: kg != null && prevKg != null ? kg - prevKg : null,
  };
}

const stat = (label, value, sub, ok) => h('div', { class: 'sum-stat' + (ok === true ? ' ok' : '') },
  h('span', { class: 'small muted' }, label), h('strong', {}, value), sub ? h('span', { class: 'small muted' }, sub) : null);

export async function renderSummary() {
  const arg = hashArg();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : todayISO();
  const s = await weekSummary(base);
  const nav = h('div', { class: 'cal-head' },
    h('a', { class: 'cal-nav', href: '#suhrn?' + isoAddDays(s.from, -7), 'aria-label': 'Predchádzajúci týždeň' }, '‹'),
    h('h2', {}, `${dm(s.from)} – ${dm(s.to)}`),
    s.to < todayISO() ? h('a', { class: 'cal-nav', href: '#suhrn?' + isoAddDays(s.from, 7), 'aria-label': 'Nasledujúci týždeň' }, '›') : h('span', { class: 'cal-nav' }));
  const n1 = (v, d = 1) => (v == null ? '—' : fmtNum(v, d));
  return h('div', {},
    h('section', { class: 'card' }, nav,
      h('h3', { class: 'sum-h' }, 'Pohyb'),
      h('div', { class: 'sum-grid' },
        stat('Tréningy', `${s.done}`, s.planned > s.done ? `z ${s.planned} naplánovaných` : 'odcvičené'),
        stat('Silový tréning', `${s.strength.value} / ${s.strength.goal} dní`, null, s.strength.value >= s.strength.goal),
        stat('Kardio', `${Math.round(s.cardio.value)} / ${s.cardio.goal} min`, 'ekv. strednej intenzity', s.cardio.value >= s.cardio.goal),
        stat('Panvové dno', `${s.pelvic} ${s.pelvic === 1 ? 'deň' : 'dní'}`)),
      h('h3', { class: 'sum-h' }, 'Jedlo'),
      s.foodDays ? h('div', { class: 'sum-grid' },
        stat('Energia', `${n1(s.kcal, 0)} kcal`, `priemer z ${dni(s.foodDays)} so záznamom`),
        stat('Bielkoviny', `${n1(s.prot, 0)} g`, s.protGoal ? `cieľ ${Math.round(s.protGoal)} g · splnené ${s.protDaysOk}/${s.foodDays} dní` : 'priemer na deň', s.protGoal && s.prot >= s.protGoal * 0.9),
      ) : h('p', { class: 'muted small' }, 'Tento týždeň žiadne zapísané jedlo.'),
      h('h3', { class: 'sum-h' }, 'Regenerácia'),
      h('div', { class: 'sum-grid' },
        stat('Spánok', s.sleep != null ? `${n1(s.sleep)} h` : '—', s.sleepN ? `priemer z ${s.sleepN === 1 ? '1 noci' : s.sleepN + ' nocí'} · cieľ ${fmtNum(s.sleepGoal, 1)} h` : 'nezadaný', s.sleep != null && s.sleep >= s.sleepGoal),
        stat('Voda', s.water != null ? `${n1(s.water)} l` : '—', `priemer · cieľ ${fmtNum(s.waterGoal, 1)} l`, s.water != null && s.water >= s.waterGoal * 0.9),
        s.suppPct != null ? stat('Vitamíny', `${s.suppPct} %`, 'odškrtnuté dávky', s.suppPct >= 90) : null,
        s.kg != null ? stat('Váha', `${n1(s.kg)} kg`, s.kgDelta != null ? `${s.kgDelta > 0 ? '+' : ''}${n1(s.kgDelta)} kg oproti minulému meraniu` : 'posledné meranie') : null),
    ),
  );
}
