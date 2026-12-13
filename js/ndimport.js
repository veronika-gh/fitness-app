// Načítanie exportu z NutriDatabaze.cz (súbor si stiahneš sama po bezplatnej registrácii).
// Dáta sa uložia LEN do tohto zariadenia. Licencia NutriDatabaze.cz zakazuje postúpiť
// dátový súbor tretej osobe – preto nie sú súčasťou appky ani repozitára.
// Podporované formáty: .xlsx a .csv (oddeľovač ; , alebo tabulátor; UTF-8 alebo Windows-1250).
import * as db from './db.js';

// Kódy zložiek (EuroFIR) v hlavičke exportu → polia appky.
// Kód je buď na začiatku bunky („ENERC [kcal]“ – skutočný export v11.26), alebo v zátvorkách („Energie [ENERC]“).
const codeOf = (hd) => { const m = String(hd).trim().match(/^([A-Z]{2,6})(?=\s*(\[|$))/) || String(hd).match(/\[([A-Z]{2,6})\]/); return m ? m[1] : null; };
const CODES = { ENERC: 'energy', FAT: 'fat', FASAT: 'satFat', CHO: 'carbs', CHOT: 'carbsTotal', FIBT: 'fiber', SUGAR: 'sugars', PROT: 'protein', NACL: 'salt', NA: 'sodium' };

// ---------- čítanie súboru ----------
async function readTable(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1250').decode(buf); }
  return parseCsv(text.replace(/^﻿/, ''));
}

function parseCsv(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Minimálna čítačka .xlsx (ZIP + XML) bez knižníc.
async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Súbor nie je platný .xlsx.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    files[name] = { method, csize, off };
    p += 46 + nlen + xlen + clen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const lnl = dv.getUint16(f.off + 26, true), lxl = dv.getUint16(f.off + 28, true);
    const data = buf.subarray(f.off + 30 + lnl + lxl, f.off + 30 + lnl + lxl + f.csize);
    if (f.method === 0) return new TextDecoder().decode(data);
    if (f.method !== 8) throw new Error('Nepodporovaná kompresia v .xlsx.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  };
}

async function readXlsx(buf) {
  const get = await unzip(buf);
  const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const ssText = await get('xl/sharedStrings.xml');
  const shared = ssText ? [...xml(ssText).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join('')) : [];
  const sheet = (await get('xl/worksheets/sheet1.xml')) || (await get('xl/worksheets/Sheet1.xml'));
  if (!sheet) throw new Error('V .xlsx sa nenašiel prvý hárok.');
  const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows = [];
  for (const r of xml(sheet).getElementsByTagName('row')) {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? (c.getElementsByTagName('t')[0]?.textContent ?? '') : v;
      row[colIdx(c.getAttribute('r') || '')] = val;
    }
    rows.push([...row].map((x) => x ?? ''));
  }
  return rows;
}

// ---------- rozpoznanie stĺpcov ----------
function findColumns(rows) {
  let best = { row: -1, score: 0 };
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const score = rows[i].filter((c) => CODES[codeOf(c)]).length;
    if (score > best.score) best = { row: i, score };
  }
  if (best.row < 0) throw new Error('V súbore sa nenašla hlavička s kódmi zložiek (napr. ENERC, PROT). Je to export z NutriDatabaze.cz?');
  const hdrRows = rows.slice(Math.max(0, best.row - 2), best.row + 1);
  const width = Math.max(...hdrRows.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, j) => hdrRows.map((r) => String(r[j] ?? '')).join(' ').trim());
  const cols = {};
  headers.forEach((hd, j) => {
    const code = codeOf(hd);
    if (code && CODES[code]) {
      const key = CODES[code];
      if (key === 'energy') (cols.energy ||= []).push({ j, unit: /kcal/i.test(hd) && !/kJ/i.test(hd) ? 'kcal' : /kJ/i.test(hd) && !/kcal/i.test(hd) ? 'kJ' : '?' });
      else if (cols[key] == null) cols[key] = j;
    }
    if (cols.name == null && (/^OrigFdNm$/i.test(hd) || (/n[áa]zev/i.test(hd) && /(češ|czech|cz)/i.test(hd)))) cols.name = j;
    if (cols.code == null && (/^OrigFdCd$/i.test(hd) || /k[óo]d/i.test(hd))) cols.code = j;
  });
  if (cols.name == null) cols.name = headers.findIndex((hd) => /n[áa]zev/i.test(hd));
  if (cols.carbs == null && cols.carbsTotal != null) cols.carbs = -2; // len celkové sacharidy
  for (const k of ['name', 'energy', 'fat', 'carbs', 'protein']) {
    if (cols[k] == null || cols[k] === -1) throw new Error(`V súbore chýba stĺpec: ${k}. Pošli mi prosím hlavičku súboru, upravím načítanie.`);
  }
  return { cols, dataStart: best.row + 1 };
}

function num(v) {
  const t = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (t === '' || t === '-' || /^n\.?a\.?$/i.test(t)) return null;
  if (/^(tr|stopy)$/i.test(t)) return 0; // stopové množstvo
  const n = Number(t.replace(/^</, ''));
  return Number.isFinite(n) ? n : null;
}

// ---------- import ----------
export async function inspectNdFile(file) {
  const rows = await readTable(file);
  const { cols, dataStart } = findColumns(rows);
  const foods = [];
  const energyCandidates = cols.energy;
  for (let i = dataStart; i < rows.length; i++) {
    const r = rows[i];
    const name = String(r[cols.name] ?? '').trim();
    if (!name) continue;
    const per100 = {
      fat: num(r[cols.fat]), satFat: cols.satFat != null ? num(r[cols.satFat]) : null,
      carbs: num(r[cols.carbs]), sugars: cols.sugars != null ? num(r[cols.sugars]) : null,
      fiber: cols.fiber != null ? num(r[cols.fiber]) : null, protein: num(r[cols.protein]),
      salt: cols.salt != null ? num(r[cols.salt]) : cols.sodium != null && num(r[cols.sodium]) != null ? (num(r[cols.sodium]) / 1000) * 2.5 : null,
    };
    // Energia: stĺpec v kcal; ak je len kJ, prepočet 1 kcal = 4,184 kJ; „1234/295“ → 295 kcal.
    let kcal = null;
    for (const e of energyCandidates) {
      const raw = String(r[e.j] ?? '');
      if (raw.includes('/')) { kcal = num(raw.split('/')[1]); break; }
      const v = num(raw);
      if (v == null) continue;
      if (e.unit === 'kcal') { kcal = v; break; }
      if (e.unit === 'kJ' && kcal == null) kcal = v / 4.184;
      if (e.unit === '?' && kcal == null) {
        const macro = 4 * (per100.carbs || 0) + 4 * (per100.protein || 0) + 9 * (per100.fat || 0) + 2 * (per100.fiber || 0);
        kcal = Math.abs(v - macro) <= Math.abs(v / 4.184 - macro) ? v : v / 4.184;
      }
    }
    // Chýbajú využiteľné sacharidy (CHO) → celkové (CHOT) mínus vláknina, ako pri EÚ označovaní.
    let carbsDerived = false;
    if (per100.carbs == null && cols.carbsTotal != null && num(r[cols.carbsTotal]) != null) {
      per100.carbs = Math.max(0, Math.round((num(r[cols.carbsTotal]) - (per100.fiber || 0)) * 100) / 100);
      carbsDerived = true;
    }
    if (kcal == null || per100.protein == null || per100.fat == null || per100.carbs == null) continue;
    per100.kcal = Math.round(kcal);
    const code = cols.code != null ? String(r[cols.code] ?? '').trim() : '';
    foods.push({ id: 'nd-' + (code || name), ndCode: code, name, ext: 'nd', basis: 'g', per100, portions: [],
      source: 'NutriDatabaze.cz' + (carbsDerived ? ' (sacharidy = celkové − vláknina, využiteľné neuvedené)' : '') });
  }
  if (!foods.length) throw new Error('Nenašla sa žiadna potravina s úplnými hodnotami.');
  return { foods, cols };
}

// Nahradí predchádzajúci import (rovnaké ID → zapísané jedlá ostanú prepojené).
export async function saveNdFoods(foods, version) {
  const existing = (await db.getAll('foods')).filter((f) => f.ext === 'nd');
  const keep = new Set(foods.map((f) => f.id));
  for (const f of existing) if (!keep.has(f.id)) await db.put('foods', { ...f, deleted: true });
  for (const f of foods) {
    const old = existing.find((x) => x.id === f.id);
    await db.put('foods', { ...f, portions: old?.portions || [], ...(old?.fav ? { fav: true } : {}), importedAt: new Date().toISOString(), ndVersion: version || '' });
  }
}
