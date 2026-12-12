// Tréning: typy, vybavenie, knižnica cvikov, výpočty.
import * as db from './db.js';

export const TYPES = {
  sila: { label: 'Sila', color: 'sila' },
  kardio: { label: 'Kardio', color: 'kardio' },
  panvove: { label: 'Panvové dno', color: 'panvove' },
  ine: { label: 'Iné (mobilita, strečing…)', color: 'ine' },
  // Voľno sa už nedá vybrať; staršie záznamy sa zobrazia ako „Iné“.
  volno: { label: 'Iné', color: 'ine', hidden: true },
};

// Miesto tréningu. Doma = cviky bez vybavenia, s gumami alebo jednoručkami;
// posilňovňa = všetko. Konkrétne vybavenie si píšeš do poznámky.
// Typy, ktoré sa dajú vybrať (bez skrytých).
export const SELECTABLE_TYPES = Object.entries(TYPES).filter(([, t]) => !t.hidden);
export const typeKey = (t) => (t === 'volno' ? 'ine' : t);

export const EQUIPMENT = {
  doma: { label: 'Doma', includes: ['bez', 'gumy', 'jednorucky', 'doma'] },
  posilnovna: { label: 'Posilňovňa', includes: ['bez', 'gumy', 'jednorucky', 'doma', 'posilnovna'] },
};

// Staršie záznamy (bez, gumy, jednoručky…) → doma.
export function placeOf(key) {
  return key === 'posilnovna' ? 'posilnovna' : 'doma';
}

export const GROUPS = {
  nohyPredne: 'Nohy – predná strana',
  zadok: 'Zadok a zadná strana stehien',
  chrbat: 'Chrbát',
  hrudnik: 'Hrudník',
  ramena: 'Ramená',
  ruky: 'Ruky',
  core: 'Stred tela',
  panvove: 'Panvové dno',
  kardio: 'Kardio',
};

// Skupiny, pre ktoré sa počíta týždenný objem sérií (ACSM 2026).
export const VOLUME_GROUPS = ['nohyPredne', 'zadok', 'chrbat', 'hrudnik', 'ramena', 'ruky', 'core'];

// mode: 'reps' = opakovania (+ kg), 'hold' = výdrž v sekundách, 'cardio' = minúty
// equip: kde sa dá cvičiť. Žiadne čísla ani zdravotné tvrdenia – len názvy a zaradenie.
const L = (id, name, group, equip, mode = 'reps', group2 = null) => ({ id, name, group, group2, equip, mode, builtin: true });
export const LIBRARY = [
  // Nohy – predná strana
  L('drep', 'Drep s vlastnou váhou', 'nohyPredne', ['bez'], 'reps', 'zadok'),
  L('drep-goblet', 'Goblet drep', 'nohyPredne', ['jednorucky', 'posilnovna'], 'reps', 'zadok'),
  L('drep-guma', 'Drep s gumou', 'nohyPredne', ['gumy'], 'reps', 'zadok'),
  L('drep-osa', 'Drep s veľkou činkou', 'nohyPredne', ['posilnovna'], 'reps', 'zadok'),
  L('vypad', 'Výpady', 'nohyPredne', ['bez', 'jednorucky'], 'reps', 'zadok'),
  L('bulharsky', 'Bulharský drep', 'nohyPredne', ['bez', 'jednorucky'], 'reps', 'zadok'),
  L('vystup', 'Výstupy na lavičku', 'nohyPredne', ['bez', 'jednorucky'], 'reps', 'zadok'),
  L('leg-press', 'Leg press', 'nohyPredne', ['posilnovna'], 'reps', 'zadok'),
  L('predkopavanie', 'Predkopávanie na stroji', 'nohyPredne', ['posilnovna']),
  // Zadok a zadná strana stehien
  L('mostik', 'Mostík (glute bridge)', 'zadok', ['bez']),
  L('mostik-1', 'Mostík na jednej nohe', 'zadok', ['bez']),
  L('hip-thrust', 'Hip thrust', 'zadok', ['jednorucky', 'posilnovna']),
  L('rdl', 'Rumunský mŕtvy ťah', 'zadok', ['jednorucky', 'posilnovna'], 'reps', 'chrbat'),
  L('rdl-guma', 'Rumunský mŕtvy ťah s gumou', 'zadok', ['gumy']),
  L('mrtvy', 'Mŕtvy ťah', 'zadok', ['posilnovna'], 'reps', 'chrbat'),
  L('zakopavanie', 'Zakopávanie na stroji', 'zadok', ['posilnovna']),
  L('abdukcia-guma', 'Unožovanie / abdukcia s gumou', 'zadok', ['gumy']),
  L('abdukcia', 'Abdukcia na stroji', 'zadok', ['posilnovna']),
  L('lytka', 'Výpony na lýtka', 'nohyPredne', ['bez', 'jednorucky', 'posilnovna']),
  // Chrbát
  L('vesla-1', 'Veslovanie jednoručkou', 'chrbat', ['jednorucky'], 'reps', 'ruky'),
  L('vesla-guma', 'Veslovanie s gumou', 'chrbat', ['gumy'], 'reps', 'ruky'),
  L('vesla-kladka', 'Veslovanie na kladke', 'chrbat', ['posilnovna'], 'reps', 'ruky'),
  L('stahovanie', 'Sťahovanie kladky', 'chrbat', ['posilnovna'], 'reps', 'ruky'),
  L('stahovanie-guma', 'Sťahovanie gumy zhora', 'chrbat', ['gumy'], 'reps', 'ruky'),
  L('zhyby', 'Zhyby (aj s dopomocou)', 'chrbat', ['posilnovna'], 'reps', 'ruky'),
  L('superman', 'Superman (záklon v ľahu)', 'chrbat', ['bez']),
  L('face-pull', 'Face pull', 'ramena', ['gumy', 'posilnovna'], 'reps', 'chrbat'),
  // Hrudník
  L('klik', 'Kliky (aj z kolien / o stenu)', 'hrudnik', ['bez'], 'reps', 'ruky'),
  L('tlak-jedn', 'Tlak s jednoručkami na lavičke', 'hrudnik', ['jednorucky'], 'reps', 'ruky'),
  L('tlak-lavicka', 'Tlak na lavičke', 'hrudnik', ['posilnovna'], 'reps', 'ruky'),
  L('tlak-guma', 'Tlak s gumou', 'hrudnik', ['gumy'], 'reps', 'ruky'),
  L('rozpaziky', 'Rozpažovanie', 'hrudnik', ['jednorucky', 'posilnovna']),
  // Ramená
  L('tlak-nad-hlavu', 'Tlak nad hlavu', 'ramena', ['jednorucky', 'posilnovna'], 'reps', 'ruky'),
  L('tlak-nad-hlavu-guma', 'Tlak nad hlavu s gumou', 'ramena', ['gumy'], 'reps', 'ruky'),
  L('upazovanie', 'Upažovanie', 'ramena', ['jednorucky', 'gumy', 'posilnovna']),
  // Ruky
  L('biceps', 'Bicepsový zdvih', 'ruky', ['jednorucky', 'gumy', 'posilnovna']),
  L('triceps', 'Tricepsové tlaky / extenzie', 'ruky', ['jednorucky', 'gumy', 'posilnovna']),
  L('dipy', 'Dipy o lavičku', 'ruky', ['bez']),
  // Stred tela
  L('plank', 'Plank', 'core', ['bez'], 'hold'),
  L('plank-bok', 'Bočný plank', 'core', ['bez'], 'hold'),
  L('dead-bug', 'Dead bug', 'core', ['bez']),
  L('bird-dog', 'Bird dog', 'core', ['bez']),
  L('pallof', 'Pallof press', 'core', ['gumy', 'posilnovna']),
  // Panvové dno
  L('pd-rychle', 'Panvové dno – rýchle sťahy', 'panvove', ['bez']),
  L('pd-vydrz', 'Panvové dno – výdrž v sťahu', 'panvove', ['bez'], 'hold'),
  // Kardio
  L('chodza', 'Rýchla chôdza', 'kardio', ['bez'], 'cardio'),
  L('beh', 'Beh', 'kardio', ['bez'], 'cardio'),
  L('bicykel', 'Bicykel / rotoped', 'kardio', ['bez', 'posilnovna'], 'cardio'),
  L('plavanie', 'Plávanie', 'kardio', ['bez'], 'cardio'),
  L('orbitrek', 'Eliptický trenažér', 'kardio', ['posilnovna'], 'cardio'),
  L('veslo-trenazer', 'Veslársky trenažér', 'kardio', ['posilnovna'], 'cardio'),
  L('schody', 'Schody / stepper', 'kardio', ['bez', 'posilnovna'], 'cardio'),
];

export async function allExercises() {
  const custom = (await db.getAll('exercises')).filter((e) => !e.deleted);
  return [...LIBRARY, ...custom].sort((a, b) => a.name.localeCompare(b.name, 'sk'));
}

export async function exerciseById(id) {
  return LIBRARY.find((e) => e.id === id) || (await db.get('exercises', id)) || null;
}

export function fitsEquipment(ex, equipKey) {
  const inc = EQUIPMENT[placeOf(equipKey)].includes;
  return ex.equip.some((e) => inc.includes(e));
}

// Ktoré skupiny cvikov sa ponúknu pre daný typ tréningu.
export function groupsForType(type) {
  if (type === 'kardio') return ['kardio'];
  if (type === 'panvove') return ['panvove', 'core'];
  return Object.keys(GROUPS).filter((g) => g !== 'kardio');
}

// ---------- Pripravenosť (pravidlo appky – nie výsledok štúdie) ----------
// energy: 1–5, sleepH: hodiny, sore: 1–5 (svalovica/bolesť), sleepGoal: z parametrov
export function suggestLoad({ energy, sleepH, sore }, sleepGoal) {
  const reasons = [];
  let score = 0;
  if (energy != null) {
    if (energy <= 2) { score -= 2; reasons.push('nízka energia'); }
    else if (energy >= 4) { score += 1; reasons.push('dobrá energia'); }
  }
  if (sleepH != null && sleepGoal) {
    if (sleepH < sleepGoal - 1) { score -= 1; reasons.push('málo spánku'); }
    else if (sleepH >= sleepGoal) { score += 1; reasons.push('dosť spánku'); }
  }
  if (sore != null) {
    if (sore >= 4) { score -= 2; reasons.push('silná svalovica alebo bolesť'); }
  }
  const mode = score <= -2 ? 'light' : score >= 2 ? 'full' : 'normal';
  return { mode, reasons };
}

export const LOAD_MODES = {
  light: { label: 'Ľahší deň', hint: 'O 1 sériu menej pri každom cviku, rezerva 3–4 opakovania (RIR 3–4).', rir: '3–4', setDelta: -1 },
  normal: { label: 'Bežný deň', hint: 'Podľa plánu, rezerva 2–3 opakovania (RIR 2–3).', rir: '2–3', setDelta: 0 },
  full: { label: 'Plný deň', hint: 'Podľa plánu, rezerva 1–2 opakovania (RIR 1–2).', rir: '1–2', setDelta: 0 },
};

// ---------- Výpočty ----------
export function doneSets(ex) {
  return (ex.sets || []).filter((s) => s.done);
}

// Ekvivalent minút strednej intenzity (WHO 2020: 75 min vysokej ≈ 150 min strednej).
export function cardioEquivalentMin(w) {
  const min = Number(w.cardio?.durationMin ?? w.durationMin) || 0;
  return w.cardio?.intensity === 'vysoka' ? min * 2 : min;
}

export async function lastPerformance(exerciseId, beforeDate, excludeWorkoutId) {
  const all = (await db.getAll('workouts'))
    .filter((w) => w.id !== excludeWorkoutId && w.date <= beforeDate && (w.exercises || []).some((e) => e.exerciseId === exerciseId && doneSets(e).length))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!all.length) return null;
  const w = all[0];
  const ex = w.exercises.find((e) => e.exerciseId === exerciseId);
  return { date: w.date, sets: doneSets(ex) };
}

export function fmtSet(s, mode) {
  if (mode === 'hold') return `${s.sec ?? '?'} s` + (s.kg ? ` × ${String(s.kg).replace('.', ',')} kg` : '');
  const r = `${s.reps ?? '?'}×`;
  return s.kg ? `${r} ${String(s.kg).replace('.', ',')} kg` : r.replace('×', ' opak.');
}

// Cviky, ktoré viac zaťažujú určité kĺby / majú dopady. Zobrazí sa len ako info,
// ak si to zapneš v profile (napr. podľa odporúčania fyzioterapeuta). Nič neblokuje.
export const STRAIN_TYPES = {
  kolenaBedra: { label: 'Kolená a bedrá', hint: 'ťažké drepy s činkou a výpady',
    ids: ['drep-osa', 'vypad', 'bulharsky'], alt: ['Mostík (glute bridge)', 'Hip thrust', 'Unožovanie / abdukcia s gumou'] },
  dopad: { label: 'Dopady (beh, skoky)', hint: 'kardio s nárazmi',
    ids: ['beh'], alt: ['Bicykel / rotoped', 'Veslársky trenažér', 'Eliptický trenažér'] },
};
export function strainInfo(exerciseId, warn = {}) {
  for (const [k, t] of Object.entries(STRAIN_TYPES)) {
    if (warn[k] && t.ids.includes(exerciseId)) return { type: k, label: t.label, alt: t.alt };
  }
  return null;
}
