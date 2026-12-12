// Etapa 4 – Zdravie: denník (energia, spánok, príznaky), import z Apple Zdravia, zdravotný súhrn.
import * as db from './db.js';
import { h, toast, todayISO, fmtDate, fmtNum, parseNum, lineChart, rerender, hashParams, plural } from './ui.js';
import { isoAddDays, sleepFor } from './goals.js';
import { parseHealthExport } from './healthimport.js';

export const SYMPTOMS = [
  'Menštruácia', 'Kŕče', 'Bolesť hlavy', 'Nadúvanie', 'Únava', 'Nevoľnosť', 'Citlivé prsia',
  'Bolesť chrbta', 'Zlé trávenie', 'Zlá nálada', 'Úzkosť', 'Akné',
];
const HEALTH_FIELDS = [
  { key: 'steps', label: 'Kroky', unit: '', digits: 0 },
  { key: 'restingHR', label: 'Pokojový pulz', unit: 'bpm', digits: 0 },
  { key: 'hrv', label: 'HRV (SDNN)', unit: 'ms', digits: 0 },
  { key: 'weightKg', label: 'Váha zo Zdravia', unit: 'kg', digits: 1 },
];
const getPrefs = async () => (await db.get('settings', 'healthPrefs'))?.value || {};
const setPrefs = async (v) => db.put('settings', { id: 'healthPrefs', value: v });

export async function renderHealth() {
  const q = hashParams();
  const date = q.get('date') || todayISO();
  const j = (await db.get('journal', date)) || { id: date, date };
  const hr = await db.get('health', date);
  const save = async () => { j.updatedAt = new Date().toISOString(); await db.put('journal', j); };

  const nav = h('div', { class: 'row day-nav' },
    h('a', { class: 'btn secondary small-btn', href: '#zdravie?date=' + isoAddDays(date, -1), 'aria-label': 'Predchádzajúci deň' }, '‹'),
    h('strong', {}, date === todayISO() ? 'Dnes' : fmtDate(date)),
    date < todayISO() ? h('a', { class: 'btn secondary small-btn', href: '#zdravie?date=' + isoAddDays(date, 1), 'aria-label': 'Nasledujúci deň' }, '›') : h('span', {}),
  );

  const scale = (key, label, lo, hi) => h('div', { class: 'scale' },
    h('div', { class: 'scale-label' }, label),
    h('div', { class: 'scale-btns' }, [1, 2, 3, 4, 5].map((n) => h('button', {
      type: 'button', class: 'sbtn' + (j[key] === n ? ' on' : ''), 'aria-pressed': j[key] === n ? 'true' : 'false',
      onclick: async () => { j[key] = j[key] === n ? null : n; await save(); rerender(); },
    }, n))),
    h('div', { class: 'scale-ends small muted' }, h('span', {}, lo), h('span', {}, hi)));

  const healthSleep = hr?.sleep ? (await sleepFromHealth(hr)) : null;
  const sleepInput = h('input', { class: 'num', type: 'text', inputmode: 'decimal', value: j.sleepH != null ? String(j.sleepH).replace('.', ',') : '',
    placeholder: healthSleep ? fmtNum(healthSleep.h, 1) : '',
    onchange: async (ev) => {
      const v = parseNum(ev.target.value);
      if (Number.isNaN(v) || (v !== null && (v < 0 || v > 16))) return toast('Spánok zadaj 0–16 h.');
      j.sleepH = v; await save(); rerender();
    } });

  const symptoms = new Set(j.symptoms || []);
  const chips = h('div', { class: 'chips' }, SYMPTOMS.map((s) => h('button', {
    type: 'button', class: 'chip' + (symptoms.has(s) ? ' on' : ''), 'aria-pressed': symptoms.has(s) ? 'true' : 'false',
    onclick: async () => { symptoms.has(s) ? symptoms.delete(s) : symptoms.add(s); j.symptoms = [...symptoms]; await save(); rerender(); },
  }, s)));

  const note = h('textarea', { rows: 3, placeholder: 'Čokoľvek ďalšie (iné príznaky, lieky, stres…)', onchange: async (ev) => { j.note = ev.target.value.trim(); await save(); toast('Uložené.'); } });
  note.value = j.note || '';

  return h('div', {},
    h('section', { class: 'card' }, nav),
    h('section', { class: 'card form' },
      h('h2', {}, 'Denník'),
      scale('energy', 'Energia', 'žiadna', 'výborná'),
      scale('mood', 'Nálada', 'zlá', 'výborná'),
      h('label', { class: 'inline-label' }, 'Spánok minulú noc (h) ', sleepInput),
      healthSleep && j.sleepH == null ? h('p', { class: 'small muted' }, `Zo Zdravia: ${fmtNum(healthSleep.h, 1)} h (${healthSleep.src}). Ak to nesedí, prepíš.`) : null,
      healthSleep && j.sleepH != null ? h('p', { class: 'small muted' }, `Zo Zdravia: ${fmtNum(healthSleep.h, 1)} h (${healthSleep.src}) – používa sa tvoj zápis. `,
        h('button', { type: 'button', class: 'linkbtn', onclick: async () => { j.sleepH = null; await save(); rerender(); } }, 'Použiť zo Zdravia')) : null,
      h('div', { class: 'scale-label' }, 'Príznaky'),
      chips,
      h('label', {}, 'Poznámka', note),
      h('p', { class: 'small muted' }, 'Ukladá sa hneď. Energiu a spánok uvidíš aj pri tréningu – podľa nich appka navrhne záťaž.'),
    ),
    hr && HEALTH_FIELDS.some((f) => hr[f.key] != null) ? h('section', { class: 'card' },
      h('h2', {}, 'Zo Zdravia'),
      h('div', { class: 'nut-grid' }, HEALTH_FIELDS.filter((f) => hr[f.key] != null).map((f) =>
        h('div', {}, h('span', { class: 'small muted' }, f.label), h('strong', {}, `${fmtNum(hr[f.key], f.digits)} ${f.unit}`)))),
    ) : null,
    await trendsCard(date),
    await importCard(),
    await summaryCard(),
  );
}

async function sleepFromHealth(hr) {
  const pref = (await getPrefs()).sleepSource;
  const src = pref && hr.sleep[pref] != null ? pref : Object.entries(hr.sleep).sort((a, b) => b[1] - a[1])[0]?.[0];
  return src ? { h: hr.sleep[src], src } : null;
}

async function trendsCard(date) {
  const from = isoAddDays(date, -29);
  const journal = await db.byDateRange('journal', from, date);
  const health = await db.byDateRange('health', from, date);
  const sleepPts = [];
  for (let d = from; d <= date; d = isoAddDays(d, 1)) {
    const s = await sleepFor(d);
    if (s) sleepPts.push({ date: d, value: s.h });
  }
  const charts = [
    ['Spánok', sleepPts, { label: 'Spánok', unit: 'h', digits: 1 }],
    ['Energia (1–5)', journal.filter((x) => x.energy != null).map((x) => ({ date: x.date, value: x.energy })), { label: 'Energia', unit: '', digits: 0 }],
    ['Nálada (1–5)', journal.filter((x) => x.mood != null).map((x) => ({ date: x.date, value: x.mood })), { label: 'Nálada', unit: '', digits: 0 }],
    ...HEALTH_FIELDS.filter((f) => f.key !== 'weightKg').map((f) => [f.label + (f.unit ? ` (${f.unit})` : ''),
      health.filter((x) => x[f.key] != null).map((x) => ({ date: x.date, value: x[f.key] })), { label: f.label, unit: f.unit, digits: f.digits }]),
  ].filter(([, pts]) => pts.length >= 2);
  const counts = {};
  for (const x of journal) for (const s of x.symptoms || []) counts[s] = (counts[s] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!charts.length && !top.length) return h('section', { class: 'card' }, h('h2', {}, 'Posledných 30 dní'), h('p', { class: 'muted' }, 'Grafy sa objavia, keď budeš mať zápisy aspoň za 2 dni.'));
  return h('section', { class: 'card' },
    h('h2', {}, 'Posledných 30 dní'),
    charts.map(([t, pts, m]) => [h('h3', {}, t), lineChart(pts, m)]),
    top.length ? [h('h3', {}, 'Príznaky (počet dní)'), h('p', {}, top.map(([s, n]) => `${s} ${n}×`).join(' · '))] : null,
  );
}

async function importCard() {
  const meta = (await db.get('settings', 'healthImport'))?.value;
  const prefs = await getPrefs();
  const progress = h('progress', { max: 1, value: 0, hidden: true, class: 'import-progress' });
  const input = h('input', { type: 'file', accept: '.zip,.xml,application/zip,text/xml', hidden: true, onchange: async (ev) => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    progress.hidden = false;
    try {
      const res = await parseHealthExport(file, (p) => { progress.value = p; });
      const dates = Object.keys(res.days);
      if (!dates.length) { toast('V exporte sa nenašli údaje o spánku, krokoch ani pulze.'); return; }
      for (const d of dates) {
        const old = (await db.get('health', d)) || { id: d, date: d };
        await db.put('health', { ...old, ...res.days[d], id: d, date: d, importedAt: new Date().toISOString() });
      }
      const sources = { ...(meta?.sleepSources || {}), ...res.sleepSources };
      await db.put('settings', { id: 'healthImport', value: { at: new Date().toISOString(), file: file.name, range: res.range, days: dates.length, sleepSources: sources } });
      if (!prefs.sleepSource && Object.keys(res.sleepSources).length) {
        await setPrefs({ ...prefs, sleepSource: Object.entries(res.sleepSources).sort((a, b) => b[1] - a[1])[0][0] });
      }
      toast(`Načítané: ${dates.length} ${plural(dates.length, 'deň', 'dni', 'dní')} (${fmtDate(res.range[0])} – ${fmtDate(res.range[1])}).`);
      rerender();
    } catch (e) {
      console.error(e);
      toast(e.message || 'Import zlyhal.');
    } finally { progress.hidden = true; }
  } });
  const sources = Object.keys(meta?.sleepSources || {});
  return h('section', { class: 'card form' },
    h('h2', {}, 'Import z Apple Zdravia'),
    meta ? h('p', { class: 'small' }, `Naposledy ${new Date(meta.at).toLocaleDateString('sk-SK')}: ${meta.days} ${plural(meta.days, 'deň', 'dni', 'dní')}, ${meta.range ? fmtDate(meta.range[0]) + ' – ' + fmtDate(meta.range[1]) : ''}.`) : null,
    h('details', {}, h('summary', {}, 'Ako na to v iPhone'),
      h('ol', { class: 'small' },
        h('li', {}, 'Otvor appku Zdravie → vpravo hore tvoja ikona → „Exportovať všetky zdravotné údaje“.'),
        h('li', {}, 'Počkaj, kým sa export pripraví, a zvoľ „Uložiť do Súborov“.'),
        h('li', {}, 'Tu ťukni „Načítať export“ a vyber súbor export.zip.')),
      h('p', { class: 'small muted' }, 'Bez registrácie a bez internetu – súbor sa spracuje v telefóne. Načítajú sa len: spánok, kroky, pokojový pulz, HRV a váha. Ak Bevel zapisuje spánok do Zdravia, objaví sa nižšie ako zdroj spánku. Opakovaný import prepíše len dni, ktoré sú v novom súbore.')),
    sources.length > 1 ? h('label', {}, 'Zdroj spánku',
      h('select', { onchange: async (ev) => { await setPrefs({ ...prefs, sleepSource: ev.target.value }); toast('Uložené.'); rerender(); } },
        sources.map((s) => h('option', { value: s, selected: s === prefs.sleepSource }, `${s} (${meta.sleepSources[s]} ${plural(meta.sleepSources[s], 'noc', 'noci', 'nocí')})`)))) : null,
    sources.length === 1 ? h('p', { class: 'small muted' }, `Zdroj spánku: ${sources[0]}`) : null,
    progress,
    h('button', { class: 'btn secondary', onclick: () => input.click() }, 'Načítať export'),
    input,
  );
}

async function summaryCard() {
  const rec = (await db.get('settings', 'medSummary'))?.value;
  const box = h('div', {});
  const view = () => box.replaceChildren(...[
    rec?.text ? h('div', { class: 'med-text' }, rec.text) : h('p', { class: 'muted' }, 'Zatiaľ prázdne.'),
    rec?.at ? h('p', { class: 'small muted' }, `Aktualizované ${new Date(rec.at).toLocaleDateString('sk-SK')}${rec.file ? ' zo súboru ' + rec.file : ''}.`) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn secondary', onclick: () => file.click() }, 'Načítať zo súboru'),
      h('button', { class: 'btn secondary', onclick: edit }, rec?.text ? 'Upraviť' : 'Napísať'),
      rec?.text ? h('button', { class: 'btn danger', onclick: async () => {
        if (!confirm('Vymazať zdravotný súhrn z tohto zariadenia?')) return;
        await db.del('settings', 'medSummary'); toast('Vymazané.'); rerender();
      } }, 'Vymazať') : null),
  ].filter(Boolean));
  const store = async (text, fileName) => {
    await db.put('settings', { id: 'medSummary', value: { text: text.trim(), at: new Date().toISOString(), file: fileName || '' } });
    toast('Uložené.'); rerender();
  };
  const edit = () => {
    const ta = h('textarea', { rows: 12 }); ta.value = rec?.text || '';
    box.replaceChildren(ta, h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => store(ta.value) }, 'Uložiť'),
      h('button', { class: 'btn secondary', onclick: view }, 'Zrušiť')));
    ta.focus();
  };
  const file = h('input', { type: 'file', accept: '.txt,.md,text/plain,text/markdown', hidden: true, onchange: async (ev) => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    if (f.size > 200_000) return toast('Súbor je príliš veľký (max 200 kB textu).');
    const text = await f.text();
    if (rec?.text && !confirm('Nahradiť existujúci súhrn obsahom súboru?')) return;
    await store(text, f.name);
  } });
  view();
  return h('section', { class: 'card form' },
    h('h2', {}, 'Zdravotný súhrn'),
    h('p', { class: 'small muted' }, 'Krátky výťah z lekárskych správ pre tvoju informáciu. Je uložený len v tomto zariadení (a v tvojej zálohe), nikdy nie na GitHube. Čísla v appke nemení – ak z neho niečo má platiť, pridaj to ako vlastný tip.'),
    box, file,
  );
}
