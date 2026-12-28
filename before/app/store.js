// On-device storage for the pilot app: this device's settings and its case records, in IndexedDB.
// Nothing here is ever sent anywhere. Clearing the browser's site data erases it, so the app asks the
// browser to keep it (persistent storage) and offers a backup file.

const DB_NAME = 'nevio-pilot';
const VERSION = 1;
let opening = null;

function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('cases')) d.createObjectStore('cases', { keyPath: 'case_id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const d = req.result;
        // Another window erased this device: let go of the database and start over, rather than block it.
        d.onversionchange = () => { d.close(); opening = null; location.reload(); };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return opening;
}

function tx(stores, mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let out;
    Promise.resolve(fn(...[].concat(stores).map(s => t.objectStore(s)))).then(v => { out = v; }, err => { reject(err); t.abort(); });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage was interrupted.'));
  }));
}
const p = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

export const getSettings = () => tx('meta', 'readonly', m => p(m.get('settings'))).then(r => r || null);
// The case counter only ever goes up: a copy of the settings held in memory must not wind it back.
export const saveSettings = s => tx('meta', 'readwrite', async m => {
  const old = await p(m.get('settings'));
  return p(m.put({ ...s, seq: Math.max(old?.seq || 0, s.seq || 0), key: 'settings' }));
});
export const allCases = () => tx('cases', 'readonly', c => p(c.getAll())).then(list => list.sort((a, b) => b.case_id.localeCompare(a.case_id)));
export const getCase = id => tx('cases', 'readonly', c => p(c.get(id))).then(r => r || null);
export const putCase = rec => tx('cases', 'readwrite', c => p(c.put(rec)));
export const deleteCase = id => tx('cases', 'readwrite', c => p(c.delete(id)));

// The photo test's answers sit beside the settings, one entry for each time it was taken, so the database keeps
// its version and an older copy of the app can still open it.
const TEST = 'photo-test:';
export const putTest = run => tx('meta', 'readwrite', m => p(m.put({ ...run, key: TEST + run.id })));
export const allTests = () => tx('meta', 'readonly', m => p(m.getAll(IDBKeyRange.bound(TEST, `${TEST}\uffff`)))).then(list => list.sort((a, b) => String(a.created).localeCompare(String(b.created))));
export const deleteTest = id => tx('meta', 'readwrite', m => p(m.delete(TEST + id)));

// Saves a new case under the next number for this device, in one transaction.
export function addCase(build) {
  return tx(['meta', 'cases'], 'readwrite', async (m, c) => {
    const s = await p(m.get('settings'));
    if (!s) throw new Error('This device is not set up.');
    // past the counter and past every case already here, so a saved case is never overwritten or refused
    const prefix = `${s.site}-${s.device}-`;
    const used = (await p(c.getAllKeys())).filter(k => String(k).startsWith(prefix)).map(k => Number(String(k).slice(prefix.length)) || 0);
    const seq = Math.max(s.seq || 0, ...used) + 1;
    const rec = build(s, seq);
    await p(c.add(rec));
    await p(m.put({ ...s, seq }));
    return rec;
  });
}

// Adds records from a backup, keeping whichever copy was updated last, and moves the counter past them.
export function restore(records, settings) {
  return tx(['meta', 'cases'], 'readwrite', async (m, c) => {
    let added = 0;
    for (const r of records) {
      const old = await p(c.get(r.case_id));
      if (!old || String(r.updated || '') > String(old.updated || '')) { await p(c.put(r)); added++; }
    }
    const s = (await p(m.get('settings'))) || settings;
    if (s) {
      const mine = records.filter(r => r.site === s.site && r.device === s.device).map(r => Number(r.case_id.split('-')[2]) || 0);
      await p(m.put({ ...s, key: 'settings', seq: Math.max(s.seq || 0, ...mine) }));
    }
    return added;
  });
}

export async function eraseAll() {
  const d = await db();
  d.close();
  opening = null;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = resolve; req.onerror = () => reject(req.error); req.onblocked = resolve;
  });
}

export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { /* not available */ }
  return false;
}
