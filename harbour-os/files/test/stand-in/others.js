// Stand-ins for the parts that Files talks to, as small as canon/parts.md allows. Only for trying Files.

const freeze = (record) => (record === undefined ? undefined : Object.freeze(structuredClone(record)));

export function createRecords() {
  const kinds = { apps: new Map(), programs: new Map(), windows: new Map(), questions: new Map(), activity: new Map() };
  let values = {};
  const fns = new Set();
  const tell = (kind, id, record) => { for (const fn of fns) fn({ kind, id, record }); };
  const put = (kind, id, record) => { kinds[kind].set(id, freeze(record)); tell(kind, id, kinds[kind].get(id)); return kinds[kind].get(id); };
  return {
    all: (kind) => [...kinds[kind].values()], get: (kind, id) => kinds[kind].get(id),
    add: (kind, fields) => { const id = fields.id ?? crypto.randomUUID().slice(0, 8); return put(kind, id, { ...fields, id }); },
    change: (kind, id, fields) => put(kind, id, { ...kinds[kind].get(id), ...fields }),
    remove(kind, id) { kinds[kind].delete(id); tell(kind, id, null); },
    on(fn) { fns.add(fn); return () => fns.delete(fn); },
    value: (name) => values[name], setValue(name, value) { values[name] = freeze(value); tell('values', name, value); },
    log(line) { this.add('activity', { at: Date.now(), times: 1, ...line }); },
    snapshot: () => ({ apps: [...kinds.apps.values()], programs: [...kinds.programs.values()].map((p) => ({ ...p, state: 'stopped' })), windows: [...kinds.windows.values()], activity: [...kinds.activity.values()], values: { ...values } }),
    load(snapshot) { for (const kind of ['apps', 'programs', 'windows', 'activity']) for (const one of snapshot[kind]) kinds[kind].set(one.id, freeze(one)); values = { ...snapshot.values }; },
  };
}

/** Draws each screen that is asked for into one window. */
export function createDesktop() {
  const screens = {}; let end = null; const notices = [];
  return {
    notices, screen(name, about) { screens[name] = about; },
    open({ screen, about }) { end?.(); const box = document.querySelector('.window'); box.hidden = false; end = screens[screen].draw(box, about); return 'w1'; },
    close() { end?.(); end = null; document.querySelector('.window').hidden = true; },
    notice(about) { notices.push(about); return () => { const at = notices.indexOf(about); if (at >= 0) notices.splice(at, 1); }; },
  };
}

export function createControls() {
  const fns = {}; const log = [];
  return {
    log, handle(name, fn) { fns[name] = fn; },
    async do(name, input, from = { by: 'script' }) {
      log.push([name, input, from]);
      try { return { ok: true, ...await fns[name](input, from, new AbortController().signal) }; } catch (error) { const { code = 'failed', message, ...more } = error; return { ok: false, code, message, ...more }; }
    },
  };
}

export function createPrograms(os) {
  const calls = [];
  return {
    calls, wait: 50,
    async stopAll() { calls.push('stopAll'); await new Promise((done) => setTimeout(done, this.wait)); },
    async bringBack(about) { calls.push(['bringBack', about]); },
    guard: (promise) => promise,
  };
}
export function createPermissions() {
  const dropped = [];
  return { dropped, secrets: { async drop(id) { dropped.push(id); }, async clear() { dropped.push('*'); } }, hide: (text) => text };
}
