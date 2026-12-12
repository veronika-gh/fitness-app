// Aktuálna hodnota parametra: posledný aktívny vlastný tip, ktorý ho mení,
// inak predvolená hodnota z overeného zdroja.
import * as db from './db.js';
import { PARAMS } from './sources.js';

export async function getParams() {
  const tips = (await db.getAll('tips')).filter((t) => t.active && t.param && PARAMS[t.param]);
  tips.sort((a, b) => (a.updatedAt || '').localeCompare(b.updatedAt || ''));
  const out = {};
  for (const [key, p] of Object.entries(PARAMS)) {
    out[key] = { ...p, key, value: p.def, overriddenBy: null };
  }
  for (const t of tips) {
    const v = Number(t.value);
    const p = PARAMS[t.param];
    if (Number.isFinite(v) && v >= p.min && v <= p.max) {
      out[t.param].value = v;
      out[t.param].overriddenBy = t;
    }
  }
  return out;
}

export async function getParam(key) {
  return (await getParams())[key].value;
}

// Povolené sú len odkazy http(s) – iné (napr. javascript:) sa nezobrazia ako odkaz.
export function safeUrl(u) {
  try {
    const url = new URL(String(u).trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
