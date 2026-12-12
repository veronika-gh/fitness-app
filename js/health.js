// Údaje zo Zdravia: import exportu z Apple Zdravia (spánok sa použije pri tréningu) a zdravotný súhrn.
import * as db from './db.js';
import { h, toast, fmtDate, rerender, plural } from './ui.js';
import { parseHealthExport } from './healthimport.js';

const getPrefs = async () => (await db.get('settings', 'healthPrefs'))?.value || {};
const setPrefs = async (v) => db.put('settings', { id: 'healthPrefs', value: v });

export async function renderHealth() {
  return h('div', {}, await importCard(), await summaryCard());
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
      if (!dates.length) { toast('V exporte sa nenašli údaje o spánku.'); return; }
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
      h('p', { class: 'small muted' }, 'Bez registrácie a bez internetu – súbor sa spracuje v telefóne. Použije sa spánok – uvidíš ho pri tréningu v „Ako sa dnes cítiš?“ a v cieľoch na Prehľade. Ak Bevel zapisuje spánok do Zdravia, objaví sa nižšie ako zdroj spánku. Opakovaný import prepíše len dni, ktoré sú v novom súbore.')),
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
