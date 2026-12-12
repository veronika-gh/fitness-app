// Zdravotný súhrn z lekárskych správ – len v tomto zariadení a v zálohe.
import * as db from './db.js';
import { h, toast, rerender } from './ui.js';

export async function renderHealth() {
  return h('div', {}, await summaryCard());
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
