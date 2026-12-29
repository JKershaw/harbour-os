// Stand-in for Files, taken from Starting's, which also says `blocked` when the workspace is open elsewhere: the lock, and the home folder and windows kept in IndexedDB when `save` is called.
export function create(os) {
  let saved = 'saved', fail = false, blocked = null;
  const fns = new Set();
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('harbour-os-3-files-standin', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const ask = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('s', mode).objectStore('s')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  return {
    lock: () => new Promise((got) => {
      const name = 'harbour-os-3-workspace-standin', keep = () => (got(), new Promise(() => {}));
      // As the real one does: while it is open elsewhere, a card waits for the person, and `blocked` says so.
      navigator.locks.request(name, { ifAvailable: true }, (lock) => { if (lock) return keep(); blocked = { why: 'Open in another tab', choices: ['Use it here'] }; fns.forEach((fn) => fn()); navigator.locks.request(name, keep); return undefined; });
    }),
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
    state: () => ({ saved, why: null, at: Date.now(), blocked }),
    on: (fn) => (fns.add(fn), () => fns.delete(fn)), persisted: async () => false, workspace: { id: 'w1', name: 'My workspace' },
    workspaces: { async list() { return [{ id: 'w1', name: 'My workspace', bytes: 10, files: 1, apps: [], opened: Date.now(), open: 'here' }]; }, async make() {}, async open() {}, async rename() {}, async remove() {}, async erase() {}, async download() {}, async bringBack() {} },
    pretend(value, broken) { saved = value; fail = broken; },
  };
}
