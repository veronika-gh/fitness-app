// Import exportu z Apple Zdravia (Zdravie → profil → Exportovať všetky zdravotné údaje → export.zip).
// Spracúva sa celý v prehliadači po častiach (súbor môže mať stovky MB), nikam sa neposiela.
// Prijíma export.zip alebo rozbalený export.xml.

// Sledované typy → kľúč v appke.
const QTY = {
  HKQuantityTypeIdentifierStepCount: 'steps',             // súčet za deň
  HKQuantityTypeIdentifierRestingHeartRate: 'restingHR',  // priemer za deň
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrv', // priemer za deň
  HKQuantityTypeIdentifierBodyMass: 'weightKg',           // posledná za deň
};
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis';
const ASLEEP = /HKCategoryValueSleepAnalysisAsleep/; // Unspecified/Core/Deep/REM (nie InBed, nie Awake)

// „2024-03-05 23:10:00 +0100“ → Date
function parseDate(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) ([+-])(\d\d)(\d\d)$/.exec(s || '');
  if (!m) return null;
  const off = (m[7] === '-' ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - off * 60000);
}
// Lokálny deň zápisu (podľa časovej zóny v zázname, nie zariadenia).
const localDay = (s) => (s || '').slice(0, 10);
// Spánok patrí ku dňu prebudenia; spánok končiaci po 18:00 sa ráta k nasledujúcemu dňu.
function sleepDay(endStr) {
  const d = localDay(endStr);
  const hour = Number((endStr || '').slice(11, 13));
  if (hour < 18) return d;
  const [y, mo, da] = d.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, da + 1)).toISOString().slice(0, 10);
}

function attrs(tag) {
  const o = {};
  for (const m of tag.matchAll(/(\w+)="([^"]*)"/g)) o[m[1]] = m[2];
  return o;
}
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// ---------- ZIP (iba čítanie hlavičiek cez file.slice, obsah ako stream) ----------
async function zipEntryStream(file, wanted) {
  const tailLen = Math.min(file.size, 65557 + 20);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Súbor nie je platný ZIP.');
  let cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || cdSize === 0xffffffff) { // ZIP64
    const loc = eocd - 20;
    if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw new Error('Nepodporovaný ZIP64.');
    const z64off = Number(tail.getBigUint64(loc + 8, true));
    const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
    cdSize = Number(z.getBigUint64(40, true)); cdOff = Number(z.getBigUint64(48, true));
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  for (let p = 0; p + 46 <= cd.byteLength;) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true);
    const nlen = cd.getUint16(p + 28, true), xlen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
    let off = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nlen));
    if (wanted(name)) {
      // ZIP64 extra field: poradie usize, csize, offset – len tie, ktoré sú 0xFFFFFFFF
      let x = p + 46 + nlen;
      const xend = x + xlen;
      while (x + 4 <= xend) {
        const id = cd.getUint16(x, true), sz = cd.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (off === 0xffffffff) { off = Number(cd.getBigUint64(q, true)); }
        }
        x += 4 + sz;
      }
      const lh = new DataView(await file.slice(off, off + 30).arrayBuffer());
      const start = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const raw = file.slice(start, start + csize).stream();
      if (method === 0) return { stream: raw, size: csize };
      if (method === 8) return { stream: raw.pipeThrough(new DecompressionStream('deflate-raw')), size: usize };
      throw new Error('Nepodporovaná kompresia v ZIP.');
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error('V ZIP sa nenašiel export.xml. Je to export z appky Zdravie?');
}

// ---------- spracovanie ----------
// onProgress(0..1). Vráti { days: {date: {...}}, sleepSources: {name: nights}, range }
export async function parseHealthExport(file, onProgress = () => {}) {
  if (typeof DecompressionStream === 'undefined' && /\.zip$/i.test(file.name)) {
    throw new Error('Tento prehliadač nevie rozbaliť ZIP. Rozbaľ ho v Súboroch a vyber export.xml.');
  }
  const isZip = /\.zip$/i.test(file.name) || file.type === 'application/zip';
  const { stream, size } = isZip
    ? await zipEntryStream(file, (n) => /(^|\/)export\.xml$/i.test(n) && !/cda/i.test(n))
    : { stream: file.stream(), size: file.size };

  const days = {};
  const day = (d) => (days[d] ||= {});
  const sleepIv = {}; // source → [[start,end,day]]
  let read = 0, buf = '', count = 0;
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();

  const handle = (tag) => {
    const t = /type="([^"]+)"/.exec(tag)?.[1];
    if (!t || (!QTY[t] && t !== SLEEP)) return;
    const a = attrs(tag);
    count++;
    if (t === SLEEP) {
      if (!ASLEEP.test(a.value || '')) return;
      const s = parseDate(a.startDate), e = parseDate(a.endDate);
      if (!s || !e || e <= s) return;
      (sleepIv[unesc(a.sourceName || '?')] ||= []).push([s.getTime(), e.getTime(), sleepDay(a.endDate)]);
      return;
    }
    const key = QTY[t], v = Number(a.value);
    if (!Number.isFinite(v)) return;
    const d = day(localDay(a.startDate));
    const src = unesc(a.sourceName || '?');
    if (key === 'steps') { d._steps ||= {}; d._steps[src] = (d._steps[src] || 0) + v; }
    else if (key === 'weightKg') { const kg = a.unit === 'lb' ? v * 0.45359237 : v; if (!d._wt || a.startDate > d._wt) { d._wt = a.startDate; d.weightKg = Math.round(kg * 10) / 10; } }
    else { (d['_' + key] ||= []).push(v); }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    read += value.length;
    buf += value;
    let i = 0;
    for (;;) {
      const s = buf.indexOf('<Record ', i);
      if (s < 0) { i = Math.max(i, buf.length - 8); break; }
      const e = buf.indexOf('>', s);
      if (e < 0) { i = s; break; }
      handle(buf.slice(s, e));
      i = e + 1;
    }
    buf = buf.slice(i);
    if (size) onProgress(Math.min(0.99, read / size)); // približne (znaky vs. bajty)
  }

  // Kroky: zdroje (iPhone, hodinky) sa prekrývajú → berie sa najvyšší súčet jedného zdroja.
  for (const d of Object.values(days)) {
    if (d._steps) d.steps = Math.round(Math.max(...Object.values(d._steps)));
    for (const k of ['restingHR', 'hrv']) if (d['_' + k]) d[k] = Math.round(d['_' + k].reduce((a, b) => a + b, 0) / d['_' + k].length);
    for (const k of Object.keys(d)) if (k.startsWith('_')) delete d[k];
  }
  // Spánok: za každý zdroj zvlášť zlúčené prekrývajúce sa úseky (hodinky zapisujú fázy).
  const sleepSources = {};
  for (const [src, iv] of Object.entries(sleepIv)) {
    iv.sort((a, b) => a[0] - b[0]);
    let cur = null;
    const flush = () => { if (cur) { const d = day(cur[2]); (d.sleep ||= {})[src] = Math.round(((d.sleep[src] || 0) + (cur[1] - cur[0]) / 36e5) * 100) / 100; } };
    for (const x of iv) {
      if (cur && x[0] <= cur[1]) { cur[1] = Math.max(cur[1], x[1]); cur[2] = x[2] > cur[2] ? x[2] : cur[2]; }
      else { flush(); cur = [...x]; }
    }
    flush();
    sleepSources[src] = Object.values(days).filter((d) => d.sleep?.[src]).length;
  }
  for (const [k, d] of Object.entries(days)) if (!Object.keys(d).length) delete days[k];
  const dates = Object.keys(days).sort();
  onProgress(1);
  return { days, sleepSources, records: count, range: dates.length ? [dates[0], dates[dates.length - 1]] : null };
}
