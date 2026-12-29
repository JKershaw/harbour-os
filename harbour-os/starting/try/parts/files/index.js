// Stand-in: the lock, and the home folder and windows kept in IndexedDB when `save` is called.
export function create(os) {
  let saved = 'saved', fail = false;
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('harbour-os-3-files-standin', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const ask = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('s', mode).objectStore('s')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  return {
    lock: () => new Promise((got) => navigator.locks.request('harbour-os-3-workspace-standin', () => (got(), new Promise(() => {})))),
    async loadFiles() { const files = await ask('readonly', (s) => s.get('files')); if (files) await os.runtime.restore(files); },
    async loadRecords() {
      const kept = await ask('readonly', (s) => s.get('records'));
      for (const w of kept?.windows ?? []) os.records.add('windows', w);
      os.records.setValue('alive', kept?.programs ?? []);
      return { welcome: !kept, strange: false };
    },
    async startSaving() { addEventListener('harbour-try-save', () => this.save()); },
    async save() {
      if (fail) throw Object.assign(new Error('The disk is full.'), { code: 'failed' });
      const pieces = await os.runtime.save();
      await ask('readwrite', (s) => s.put(pieces, 'files'));
      await ask('readwrite', (s) => s.put({ windows: os.records.all('windows'), programs: os.records.all('programs').filter((p) => p.state === 'running') }, 'records'));
      saved = 'saved';
    },
    state: () => ({ saved, why: null, at: Date.now() }),
    on: () => () => {}, persisted: async () => false, workspace: { id: 'w1', name: 'My workspace' },
    workspaces: { async list() { return [{ id: 'w1', name: 'My workspace', bytes: 10, files: 1, apps: [], opened: Date.now(), open: 'here' }]; }, async make() {}, async open() {}, async rename() {}, async remove() {}, async erase() {}, async download() {}, async bringBack() {} },
    pretend(value, broken) { saved = value; fail = broken; },
  };
}
