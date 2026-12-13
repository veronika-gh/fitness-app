// Pripomienky cez Kalendár iPhonu: appka vytvorí súbor .ics s opakovanými udalosťami
// a upozornením. Nič sa neposiela na server – súbor otvoríš a pridáš do Kalendára.
import * as db from './db.js';
import { h, toast } from './ui.js';

const DAYS = [['MO', 'Po'], ['TU', 'Ut'], ['WE', 'St'], ['TH', 'Št'], ['FR', 'Pi'], ['SA', 'So'], ['SU', 'Ne']];
const DEFAULTS = {
  suppMorning: { on: true, time: '08:00' },
  suppEvening: { on: true, time: '21:00' },
  training: { on: false, time: '17:30', days: ['MO', 'WE', 'FR'] },
  weekly: { on: true, time: '19:00' },     // nedeľa: týždenný súhrn + záloha
  measure: { on: true, time: '08:00' },    // 1. deň v mesiaci: meranie tela
};
const ITEMS = [
  { key: 'suppMorning', label: 'Vitamíny ráno', title: 'Vitamíny – ráno', rule: () => 'FREQ=DAILY', every: 'každý deň' },
  { key: 'suppEvening', label: 'Vitamíny večer', title: 'Vitamíny – večer', rule: () => 'FREQ=DAILY', every: 'každý deň' },
  { key: 'training', label: 'Tréning', title: 'Tréning', rule: (c) => `FREQ=WEEKLY;BYDAY=${c.days.join(',')}`, days: true },
  { key: 'weekly', label: 'Týždenný súhrn a záloha', title: 'Fitness: týždenný súhrn a záloha', rule: () => 'FREQ=WEEKLY;BYDAY=SU', every: 'v nedeľu' },
  { key: 'measure', label: 'Meranie tela', title: 'Fitness: meranie tela', rule: () => 'FREQ=MONTHLY;BYMONTHDAY=1', every: '1. deň v mesiaci' },
];

async function load() {
  const v = (await db.get('settings', 'reminders'))?.value || {};
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, { ...d, ...(v[k] || {}) }]));
}

const pad = (n) => String(n).padStart(2, '0');
const esc = (t) => String(t).replace(/[\;,]/g, (m) => '\\' + m);

export function buildIcs(cfg, now = new Date()) {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fitness-app//pripomienky//SK', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const it of ITEMS) {
    const c = cfg[it.key];
    if (!c.on || (it.days && !c.days.length)) continue;
    const [hh, mm] = c.time.split(':');
    lines.push('BEGIN:VEVENT', `UID:fitness-${it.key}@fitness-app`, `DTSTAMP:${stamp}`,
      // Bez časového pásma = miestny čas zariadenia.
      `DTSTART:${day}T${hh}${mm}00`, 'DURATION:PT10M', `RRULE:${it.rule(c)}`, `SUMMARY:${esc(it.title)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(it.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export async function renderReminders() {
  const cfg = await load();
  const save = async () => db.put('settings', { id: 'reminders', value: cfg });
  const row = (it) => {
    const c = cfg[it.key];
    const time = h('input', { type: 'time', value: c.time, class: 'time-in', 'aria-label': it.label + ' – čas',
      onchange: async (ev) => { if (ev.target.value) { c.time = ev.target.value; await save(); } } });
    return h('div', { class: 'rem-row' },
      h('label', { class: 'rem-main' },
        h('input', { type: 'checkbox', class: 'switch', checked: c.on, onchange: async (ev) => { c.on = ev.target.checked; await save(); } }),
        h('span', {}, h('strong', {}, it.label), it.every ? h('span', { class: 'small muted block' }, it.every) : null)),
      time,
      it.days ? h('div', { class: 'day-pick' }, DAYS.map(([k, l]) => h('button', {
        type: 'button', class: 'day-btn' + (c.days.includes(k) ? ' on' : ''), 'aria-pressed': c.days.includes(k) ? 'true' : 'false',
        onclick: async (ev) => {
          c.days = c.days.includes(k) ? c.days.filter((d) => d !== k) : DAYS.map(([d]) => d).filter((d) => d === k || c.days.includes(d));
          ev.currentTarget.classList.toggle('on'); ev.currentTarget.setAttribute('aria-pressed', c.days.includes(k) ? 'true' : 'false'); await save();
        } }, l))) : null,
    );
  };
  return h('div', {},
    h('section', { class: 'card' }, ITEMS.map(row)),
    h('section', { class: 'card' },
      h('button', { class: 'btn', onclick: async () => {
        if (!ITEMS.some((it) => cfg[it.key].on)) return toast('Zapni aspoň jednu pripomienku.');
        const file = new File([buildIcs(cfg)], 'fitness-pripomienky.ics', { type: 'text/calendar' });
        const url = URL.createObjectURL(file);
        const a = h('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        toast('Súbor s pripomienkami je pripravený.');
      } }, 'Pridať do Kalendára'),
      h('p', { class: 'small muted' }, 'Otvorí sa súbor .ics – na iPhone ťukni „Pridať všetko“. Keď niečo zmeníš, staré udalosti v Kalendári vymaž a pridaj nové.'),
    ),
  );
}
