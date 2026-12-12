// Vitamíny a doplnky: zoznam (čo a koľko) + denné odškrtávanie. Appka nič neodporúča.
// Zoznam: settings 'supplements' = [{ id, name, dose, active }]
// Odškrtnuté: journal[date].supps = { [id]: { name, dose, at } } (kópia názvu a dávky pre históriu)
import * as db from './db.js';
import { h, toast, todayISO, fmtDate, rerender, hashArg } from './ui.js';
import { isoAddDays } from './goals.js';

export async function getSupplements() {
  return (await db.get('settings', 'supplements'))?.value || [];
}
const saveList = (list) => db.put('settings', { id: 'supplements', value: list });

async function toggle(date, s) {
  const j = (await db.get('journal', date)) || { id: date, date };
  j.supps ||= {};
  if (j.supps[s.id]) delete j.supps[s.id];
  else j.supps[s.id] = { name: s.name, dose: s.dose || '', at: new Date().toISOString() };
  await db.put('journal', j);
}

// Karta na Prehľad: dnešné odškrtávanie.
export async function supplementsCard(date = todayISO()) {
  const list = (await getSupplements()).filter((s) => s.active !== false);
  if (!list.length) return null;
  const taken = (await db.get('journal', date))?.supps || {};
  const n = list.filter((s) => taken[s.id]).length;
  return h('section', { class: 'card' },
    h('h3', {}, `Vitamíny dnes (${n}/${list.length})`),
    list.map((s) => h('label', { class: 'check-row' + (taken[s.id] ? ' on' : '') },
      h('input', { type: 'checkbox', checked: !!taken[s.id], onchange: async () => { await toggle(date, s); rerender(); } }),
      h('span', {}, h('strong', {}, s.name), s.dose ? h('span', { class: 'muted' }, ' · ' + s.dose) : null))),
    h('a', { class: 'small', href: '#vitaminy' }, 'Upraviť zoznam / história'),
  );
}

// Viac → Vitamíny: zoznam + história za 14 dní.
export async function renderSupplements() {
  const list = await getSupplements();
  const today = todayISO();
  const days = Array.from({ length: 14 }, (_, i) => isoAddDays(today, -i));
  const journals = Object.fromEntries((await db.byDateRange('journal', days[13], today)).map((j) => [j.date, j]));

  const form = h('form', { class: 'form', onsubmit: async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const name = String(fd.get('name')).trim();
    if (!name) return toast('Zadaj názov.');
    list.push({ id: db.newId(), name, dose: String(fd.get('dose')).trim(), active: true });
    await saveList(list); toast('Pridané.'); rerender();
  } },
    h('label', {}, 'Názov', h('input', { name: 'name', placeholder: 'napr. Vitamín D' })),
    h('label', {}, 'Koľko (nepovinné)', h('input', { name: 'dose', placeholder: 'napr. 1 kapsula, 2000 IU' })),
    h('button', { class: 'btn', type: 'submit' }, '+ Pridať'),
  );

  const row = (s, i) => h('div', { class: 'list-item edit-row' + (s.active === false ? ' muted' : '') },
    h('div', { class: 'edit-row-text' }, h('strong', {}, s.name), h('span', { class: 'small muted' }, (s.dose || '') + (s.active === false ? ' · pozastavené' : ''))),
    h('div', { class: 'row' },
      h('a', { class: 'btn secondary small-btn', href: '#vitamin?' + encodeURIComponent(s.id) }, 'Upraviť'),
      h('button', { class: 'btn secondary small-btn', 'aria-label': 'Posunúť vyššie', disabled: i === 0, onclick: async () => {
        [list[i - 1], list[i]] = [list[i], list[i - 1]]; await saveList(list); rerender();
      } }, '↑')),
  );

  const history = list.length ? h('div', { class: 'supp-hist' },
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, ''), list.map((s) => h('th', { scope: 'col' }, s.name)))),
      h('tbody', {}, days.map((d) => {
        const t = journals[d]?.supps || {};
        return h('tr', {}, h('th', { scope: 'row' }, d === today ? 'dnes' : fmtDate(d).replace(/ \d{4}$/, '')),
          list.map((s) => h('td', {}, t[s.id] ? h('button', { class: 'hist-on', 'aria-label': `${s.name} ${fmtDate(d)} užité – zrušiť`, onclick: async () => { await toggle(d, s); rerender(); } }, '✓')
            : h('button', { class: 'hist-off', 'aria-label': `${s.name} ${fmtDate(d)} – označiť ako užité`, onclick: async () => { await toggle(d, s); rerender(); } }, '·'))));
      })),
    ),
    h('p', { class: 'small muted' }, 'Ťuknutím doplníš alebo zrušíš aj spätne.'),
  ) : null;

  return h('div', {},
    h('section', { class: 'card' },
      h('p', { class: 'small muted' }, 'Čo užívaš a koľko. Každý deň si to odškrtneš na Prehľade. Appka k tomu nič neodporúča.'),
      list.length ? list.map(row) : h('p', { class: 'muted' }, 'Zatiaľ nič.'),
    ),
    h('section', { class: 'card' }, h('h2', {}, 'Pridať'), form),
    history ? h('section', { class: 'card' }, h('h2', {}, 'Posledných 14 dní'), history) : null,
  );
}

export async function renderSupplementForm() {
  const id = hashArg();
  const list = await getSupplements();
  const s = list.find((x) => x.id === id);
  if (!s) { location.hash = 'vitaminy'; return h('div', {}); }
  return h('section', { class: 'card' }, h('form', { class: 'form', onsubmit: async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const name = String(fd.get('name')).trim();
    if (!name) return toast('Zadaj názov.');
    Object.assign(s, { name, dose: String(fd.get('dose')).trim(), active: fd.get('active') === 'on' });
    await saveList(list); toast('Uložené.'); location.hash = 'vitaminy';
  } },
    h('label', {}, 'Názov', h('input', { name: 'name', value: s.name })),
    h('label', {}, 'Koľko', h('input', { name: 'dose', value: s.dose || '' })),
    h('label', { class: 'check-row' }, h('input', { type: 'checkbox', name: 'active', checked: s.active !== false }), h('span', {}, 'Užívam (vypni, ak si to dočasne prestala užívať)')),
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'submit' }, 'Uložiť'),
      h('a', { class: 'btn secondary', href: '#vitaminy' }, 'Zrušiť'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm(`Vymazať „${s.name}“ zo zoznamu? Odškrtnutá história ostane v zálohe.`)) return;
        await saveList(list.filter((x) => x.id !== s.id)); toast('Vymazané.'); location.hash = 'vitaminy';
      } }, 'Vymazať')),
  ));
}
