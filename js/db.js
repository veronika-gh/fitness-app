// IndexedDB – všetky dáta zostávajú len v zariadení.
const DB_NAME = 'fitness-app';
const DB_VERSION = 2;

// Zoznam úložísk. Každý záznam má kľúč "id"; tie s dátumom majú index "date".
export const STORES = {
  settings: { dated: false },      // nastavenia a profil (id = názov nastavenia)
  workouts: { dated: true },       // tréningy v kalendári
  templates: { dated: false },     // šablóny tréningov (napr. od trénera)
  exercises: { dated: false },     // vlastné cviky
  foods: { dated: false },         // potraviny zadané z obalu (na 100 g)
  foodLog: { dated: true },        // čo som zjedla
  mealPlan: { dated: false },      // jedálniček
  bodyWeight: { dated: true },     // telesná váha
  journal: { dated: true },        // denník: cyklus, energia, spánok, príznaky
  health: { dated: true },         // zdravotné údaje (import, laboratórium…)
  tips: { dated: false },          // vlastné tipy a pravidlá so zdrojom
};

let dbPromise;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const os = db.createObjectStore(name, { keyPath: 'id' });
          if (cfg.dated) os.createIndex('date', 'date');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transakcia zrušená'));
  });
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(store) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function get(store, id) {
  const db = await openDB();
  return wrap(db.transaction(store).objectStore(store).get(id));
}

export async function put(store, value) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await done(tx);
  return value;
}

export async function del(store, id) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx);
}

export async function byDateRange(store, from, to) {
  const db = await openDB();
  const idx = db.transaction(store).objectStore(store).index('date');
  return wrap(idx.getAll(IDBKeyRange.bound(from, to)));
}

export function newId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

// ---------- Záloha ----------
export const BACKUP_FORMAT = 'fitness-app-backup';

export async function exportAll() {
  const data = {};
  for (const name of Object.keys(STORES)) data[name] = await getAll(name);
  return { format: BACKUP_FORMAT, version: DB_VERSION, exportedAt: new Date().toISOString(), data };
}

// Overí zálohu a vráti počty záznamov (bez zmeny dát).
export function inspectBackup(obj) {
  if (!obj || obj.format !== BACKUP_FORMAT || typeof obj.data !== 'object') {
    throw new Error('Toto nie je záloha z tejto appky.');
  }
  const counts = {};
  for (const [name, rows] of Object.entries(obj.data)) {
    if (!(name in STORES)) continue;
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id === 'undefined')) {
      throw new Error(`Záloha je poškodená (časť „${name}“).`);
    }
    counts[name] = rows.length;
  }
  return counts;
}

// Nahradí všetky dáta obsahom zálohy – v jednej transakcii (buď všetko, alebo nič).
export async function importAll(obj) {
  inspectBackup(obj);
  const db = await openDB();
  const names = Object.keys(STORES);
  const tx = db.transaction(names, 'readwrite');
  for (const name of names) {
    const os = tx.objectStore(name);
    os.clear();
    for (const row of obj.data[name] || []) os.put(row);
  }
  await done(tx);
}
