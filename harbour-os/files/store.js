// Built from canon/harbour-os/files.md. The browser's database: what is in it stands at the top of index.js.

const NAME = 'harbour-os-3-files';
let opening = null;

function open() {
  opening ??= new Promise((done, fail) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('workspaces', { keyPath: 'id' });
      db.createObjectStore('records');
      db.createObjectStore('pieces');
      db.createObjectStore('drafts');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      db.onclose = () => { opening = null; };
      done(db);
    };
    request.onerror = () => { opening = null; fail(request.error); };
  });
  return opening;
}

/** A request of the database as a promise. */
export const ask = (request) => new Promise((done, fail) => {
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});

/**
 * Everything `fn` does happens at one moment, or not at all.
 * @param {string[]} stores
 * @param {'readonly' | 'readwrite'} mode
 * @param {(tables: Record<string, IDBObjectStore>) => Promise<any> | any} fn May only wait for `ask`.
 */
export async function at(stores, mode, fn) {
  const db = await open();
  const change = db.transaction(stores, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' });
  const ended = new Promise((done, fail) => {
    change.oncomplete = done;
    change.onabort = () => fail(change.error ?? new DOMException('The save was broken off', 'AbortError'));
  });
  ended.catch(() => {});
  let value;
  try {
    value = await fn(Object.fromEntries(stores.map((name) => [name, change.objectStore(name)])));
  } catch (error) {
    try { change.abort(); } catch { /* it has ended already */ }
    throw error;
  }
  await ended;
  return value;
}

/** Every key that begins with this workspace. */
export const all = (id) => IDBKeyRange.bound([id], [id, []]);
