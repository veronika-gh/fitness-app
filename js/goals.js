// Denné a týždenné ciele a ich plnenie.
// Farby: ≥ 90 % zelená, 70–89 % oranžová, < 70 % červená.
import * as db from './db.js';
import { getParams } from './params.js';
import { cardioEquivalentMin } from './training.js';

// Deň/týždeň ešte prebieha → nesplnený cieľ sa nefarbí na červeno (ráno je prirodzene všetko na nule).
const isoLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const EVAL_HOUR = 20;
export function dayOpen(date) {
  return date === isoLocal() && new Date().getHours() < EVAL_HOUR;
}
export function weekOpen(date) {
  const now = new Date();
  if (weekStart(date) !== weekStart(isoLocal(now))) return false;
  return !(now.getDay() === 0 && now.getHours() >= EVAL_HOUR);
}

export const PAL_LEVELS = [
  { value: 1.4, label: 'Sedavý (1,4)' },
  { value: 1.6, label: 'Stredne aktívny (1,6)' },
  { value: 1.8, label: 'Aktívny (1,8)' },
  { value: 2.0, label: 'Veľmi aktívny (2,0)' },
];

// Mifflin-St Jeor (1990), ženy: 10 × kg + 6,25 × cm − 5 × vek − 161.
export function bmrFemale(kg, cm, age) {
  return 10 * kg + 6.25 * cm - 5 * age - 161;
}

// overLimit: nad túto hranicu (v %) je cieľ prekročený → oranžová (napr. kalórie).
// Horný limit: do 90 % v poriadku, 90–100 % blízko limitu, nad 100 % prekročené.
export function limitLevel(pct) {
  return pct > 100 ? 'low' : pct > 90 ? 'mid' : 'good';
}

export function level(pct, overLimit = null) {
  if (overLimit && pct > overLimit) return 'over';
  if (pct >= 90) return 'good';
  if (pct >= 70) return 'mid';
  return 'low';
}

export const LEVEL_LABEL = { good: 'splnené', mid: 'takmer', low: 'nedostatočne', over: 'prekročené' };

export function isoAddDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  const z = (x) => String(x).padStart(2, '0');
  return `${dt.getFullYear()}-${z(dt.getMonth() + 1)}-${z(dt.getDate())}`;
}

// Pondelok týždňa, do ktorého patrí dátum.
export function weekStart(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // 0 = pondelok
  return isoAddDays(iso, -dow);
}

// Vek v rokoch k dnešku z dátumu narodenia (YYYY-MM-DD).
export function ageFrom(birthDate, today = new Date()) {
  const [y, m, d] = birthDate.split('-').map(Number);
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

// Posledná zapísaná hodnota danej veličiny k dátumu (merania nemusia mať všetky hodnoty).
export async function latestValue(key, upTo) {
  const rows = (await db.getAll('bodyWeight')).filter((r) => r[key] != null && r.date <= upTo);
  rows.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  return rows.length ? rows[rows.length - 1][key] : null;
}

const sum = (rows, key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);

// Spánok za noc pred dňom `date` (zadáva sa pri tréningu).
export async function sleepFor(date) {
  const j = await db.get('journal', date);
  return j?.sleepH != null ? { h: Number(j.sleepH), from: 'journal' } : null;
}

// Vráti zoznam cieľov: { key, label, unit, value, goal, missing? }
export async function dailyGoals(date) {
  const P = await getParams();
  const profile = (await db.get('settings', 'profile'))?.value;
  const kg = await latestValue('kg', date);
  const food = await db.byDateRange('foodLog', date, date);
  const journal = await db.get('journal', date);
  const sleep = await sleepFor(date);

  // Bazálny metabolizmus: z merania (ak si to zvolila a existuje), inak Mifflin-St Jeor.
  const age = profile?.birthDate ? ageFrom(profile.birthDate) : profile?.age;
  let bmr = null, bmrMissing = null;
  if (profile?.bmrSource === 'measured') bmr = await latestValue('bmrKcal', date);
  if (bmr == null) {
    if (profile?.heightCm && age && kg) bmr = bmrFemale(kg, profile.heightCm, age);
    else bmrMissing = 'Doplň výšku, dátum narodenia a váhu v profile.';
  }
  const open = dayOpen(date);
  const kcalGoal = bmr ? Math.round(bmr * (profile?.pal || 1.4) + (P.kcalOffset?.value || 0)) : null;

  return [
    { key: 'kcal', label: 'Energia', unit: 'kcal', value: sum(food, 'kcal'), goal: kcalGoal, overLimit: 110, pending: open,
      missing: bmrMissing, link: '#profil' },
    { key: 'protein', label: 'Bielkoviny', unit: 'g', value: sum(food, 'protein'), pending: open,
      goal: kg ? Math.round(P.proteinGPerKg.value * kg) : null,
      missing: kg ? null : 'Zapíš si váhu v meraniach.', link: '#profil' },
    { key: 'fiber', label: 'Vláknina', unit: 'g', value: sum(food, 'fiber'), goal: P.fiberG.value, pending: open },
    // Horné limity (WHO). Nasýtené tuky: % z cieľa energie, bez cieľa z toho, čo už bolo zjedené.
    { key: 'salt', label: 'Soľ (najviac)', unit: 'g', digits: 1, limit: true, value: sum(food, 'salt'), goal: P.saltMaxG.value },
    { key: 'satFat', label: 'Nasýtené tuky (najviac)', unit: 'g', digits: 1, limit: true, value: sum(food, 'satFat'),
      goal: (kcalGoal || sum(food, 'kcal')) ? Math.round(((kcalGoal || sum(food, 'kcal')) * P.satFatPctMax.value) / 100 / 9) : null,
      missing: 'Zatiaľ nie je známy príjem ani cieľ energie.' },
    { key: 'water', label: 'Voda (vypitá)', unit: 'l', digits: 2, value: Number(journal?.waterL) || 0, goal: P.waterL.value, pending: open },
    { key: 'sleep', label: 'Spánok', unit: 'h', value: sleep?.h || 0, goal: P.sleepH.value, pending: !sleep },
  ];
}

export async function weeklyGoals(date) {
  const P = await getParams();
  const from = weekStart(date);
  const to = isoAddDays(from, 6);
  const done = (await db.byDateRange('workouts', from, to)).filter((w) => w.done);
  const cardioMin = done.filter((w) => w.type === 'kardio').reduce((a, w) => a + cardioEquivalentMin(w), 0);
  const strengthDays = new Set(done.filter((w) => w.type === 'sila').map((w) => w.date)).size;
  return [
    { key: 'cardio', label: 'Kardio (ekv. strednej intenzity)', unit: 'min', value: cardioMin, goal: P.cardioMinWeek.value, pending: weekOpen(date) },
    { key: 'strength', label: 'Silový tréning', unit: 'dni', value: strengthDays, goal: P.strengthDaysWeek.value, pending: weekOpen(date) },
  ];
}

export function percent(value, goal) {
  if (!goal) return null;
  return Math.round((value / goal) * 100);
}
