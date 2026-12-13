// Spoločné prvky: riadok s pruhom plnenia, krúžok energie, legenda farieb.
import { h, svgEl } from './ui.js';
import { percent, level, limitLevel, LEVEL_LABEL, EVAL_HOUR } from './goals.js';

const LIMIT_LABEL = { good: 'v limite', mid: 'blízko limitu', low: 'nad limitom' };
function rowLevel(g, pct) {
  if (g.limit) return limitLevel(pct);
  const lvl = level(pct, g.overLimit);
  // Deň/týždeň ešte beží: nesplnené zatiaľ neutrálne. Po skončení nesplnený cieľ oranžovo –
  // červená je len pre prekročený limit (soľ, nasýtené tuky).
  if (lvl === 'mid' || lvl === 'low') return g.pending ? 'pending' : 'mid';
  return lvl;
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
  const label = lvl === 'pending' ? 'priebežne' : g.limit ? LIMIT_LABEL[lvl] : lvl === 'mid' ? 'nesplnené' : LEVEL_LABEL[lvl];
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

export function colorLegend() {
  return h('details', { class: 'legend-info' },
    h('summary', {}, 'ⓘ Čo znamenajú farby'),
    h('p', { class: 'small muted' },
      h('span', { class: 'dot good' }), ' splnené (≥ 90 %)  ', h('span', { class: 'dot mid' }), ' nesplnené', h('br'),
      h('span', { class: 'dot pending' }), ` priebežne – deň ešte beží, farbu ukáže po ${EVAL_HOUR}:00 (týždeň v nedeľu večer)`, h('br'),
      h('span', { class: 'dot over' }), ' energia nad 110 % = prekročené', h('br'),
      'Soľ a nasýtené tuky sú limity: zelená = v limite, oranžová = blízko, ', h('span', { class: 'dot low' }), ' červená = nad limitom.'));
}

