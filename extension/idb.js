const DB = 'gridshot', STORE = 'shots';

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export const putShot = shot => tx('readwrite', s => s.put(shot));
export const getShot = id => tx('readonly', s => s.get(id));

export function pruneShots(maxAgeMs) {
  const cutoff = Date.now() - maxAgeMs;
  return tx('readwrite', s => {
    s.openCursor().onsuccess = e => {
      const c = e.target.result;
      if (!c) return;
      if (c.value.created < cutoff) c.delete();
      c.continue();
    };
  });
}
