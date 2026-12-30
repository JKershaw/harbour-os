// The other parts, as far as Programs uses them, doing what parts.md says and no more.

export function records() {
  const kinds = { apps: new Map(), programs: new Map(), windows: new Map(), questions: new Map() };
  const values = {};
  const listeners = new Set();
  let n = 0;
  const tell = (news) => { for (const fn of [...listeners]) fn(news); };
  const me = {
    lines: [],
    entries: [], // the same lines, whole
    history: [], // of programs: [id, state]
    all: (kind) => [...kinds[kind].values()],
    get: (kind, id) => kinds[kind].get(id),
    add(kind, fields) {
      const id = fields.id ?? `${kind[0]}${(n += 1)}`;
      const record = Object.freeze({ ...fields, id });
      kinds[kind].set(id, record);
      if (kind === 'programs') me.history.push([id, record.state]);
      tell({ kind, id, record });
      return record;
    },
    change(kind, id, fields) {
      const old = kinds[kind].get(id);
      if (!old) throw new Error(`no ${kind} ${id}`);
      const record = Object.freeze({ ...old, ...fields });
      kinds[kind].set(id, record);
      if (kind === 'programs' && old.state !== record.state) me.history.push([id, record.state]);
      tell({ kind, id, record });
      return record;
    },
    remove(kind, id) {
      kinds[kind].delete(id);
      tell({ kind, id, record: null });
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    value: (name) => values[name],
    setValue(name, value) {
      values[name] = Object.freeze(value);
      tell({ kind: 'values', id: name, record: value });
    },
    log: (line) => { me.entries.push(line); me.lines.push(line.text); },
    /** What a save and a reload leave. */
    snapshot() {
      const windows = me.all('windows').filter(({ shows }) => shows.port === undefined);
      const programs = me.all('programs').filter(({ id }) => windows.some(({ shows }) => shows.program === id))
        .map(({ pages, ...one }) => ({ ...one, state: 'stopped' }));
      return structuredClone({ apps: me.all('apps'), programs, windows, values });
    },
    load(snapshot) {
      for (const kind of ['apps', 'programs', 'windows']) for (const one of snapshot[kind]) kinds[kind].set(one.id, Object.freeze(one));
      Object.assign(values, snapshot.values);
      n = 1000;
    },
  };
  return me;
}

export function desktop(os) {
  const me = {
    notices: [],
    open(shows, { instead } = {}) {
      if (instead && os.records.get('windows', instead)) {
        os.records.change('windows', instead, { shows });
        return instead;
      }
      return os.records.add('windows', { shows, layer: os.records.all('windows').length }).id;
    },
    close(id) {
      const { shows } = os.records.get('windows', id);
      os.records.remove('windows', id);
      if (shows.program && shows.port === undefined) os.programs.stop(shows.program).catch(() => {});
    },
    title: (id) => {
      const { app, line } = os.records.get('programs', os.records.get('windows', id).shows.program);
      return line ?? os.records.get('apps', app).name;
    },
    notice(about) {
      const one = { ...about, open: true };
      me.notices.push(one);
      return () => { one.open = false; };
    },
  };
  return me;
}

/** Everything but the runtime. */
export function world(runtime, snapshot) {
  const os = { runtime };
  os.records = records();
  os.desktop = desktop(os);
  os.actions = {};
  os.controls = {
    handle: (name, fn) => { os.actions[name] = fn; },
    // Only `read_terminal`, which is Desktop's: the last lines stand for what the screen shows.
    do: async (name, { program }) => ({ ok: true, text: os.programs.text(program).split('\n').slice(-24).join('\n') }),
  };
  os.permissions = { env: async () => ({}), sites: sites() };
  os.files = { state: () => ({ saved: 'saved', at: Date.now() - 180000 }) };
  os.starting = { restarts: [], restart: async (how) => { os.starting.restarts.push(how); } };
  if (snapshot) os.records.load(snapshot);
  else {
    os.records.add('apps', { id: 'terminal', name: 'Terminal', start: { command: 'shell', args: [], folder: '/home/me' } });
    os.records.add('apps', { id: 'hello', name: 'Hello', start: { command: 'node', args: ['server.js'], folder: '/home/me/apps/hello' }, extraArgs: ['--extra'] });
  }
  return os;
}

/** The sites of Permissions, as parts.md names them: `state`, `set` and `on`. Nothing else of them is there. */
function sites() {
  const listeners = new Set();
  let now = { choice: 'only', only: [], except: [], server: [], owner: false };
  return {
    state: () => now,
    set: (change) => { now = { ...now, ...change }; for (const fn of [...listeners]) fn(); },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** A runtime in which nothing really runs. Each program does what the test tells it. */
export function pretendRuntime() {
  const changed = (file) => { for (const { path, fn } of me.watches) if (file.startsWith(`${path}/`)) queueMicrotask(fn); };
  const ports = new Set();
  const links = new Set();
  const unanswered = new Set();
  const me = {
    programs: [],
    folders: [],
    answering: true,
    onStart: () => {},
    async run(what) {
      if (!me.answering || me.startsNothing) return new Promise(() => {});
      if (what.args[1] === '0') return { ended: Promise.resolve({ code: 0 }) }; // only asked whether it works
      let end, left;
      const listeners = new Set();
      const program = {
        what, written: [], size: what.size, asked: 0, forced: 0,
        ended: new Promise((resolve) => { end = (code) => resolve({ code }); }),
        itself: new Promise((resolve) => { left = resolve; }),
        onOutput(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        async write(text) { program.written.push(text); program.onWrite?.(text); },
        async resize(size) { program.size = size; },
        async ask() { program.asked += 1; if (program.onAsk) program.onAsk(); else end(143); },
        async force() { program.forced += 1; if (!program.immortal) end(137); },
        // for tests
        print: (text) => { for (const fn of listeners) fn(text); },
        end: (code) => { left(); end(code); },
        leave: () => left(), // its own process has ended, and what it left behind serves on
        serve: (port, known = true) => me.port({ port, open: true, address: `https://${port}.example`, program: known ? program : null }),
        unserve: (port) => me.port({ port, open: false, address: `https://${port}.example`, program }),
      };
      me.programs.push(program);
      me.onStart(program);
      return program;
    },
    link: (address) => { for (const fn of links) fn(address); },
    onLink(fn) { links.add(fn); return () => links.delete(fn); },
    noAnswer: (news) => { for (const fn of unanswered) fn(news); },
    onNoAnswer(fn) { unanswered.add(fn); return () => unanswered.delete(fn); },
    port: (news) => { for (const fn of ports) fn(news); },
    onPort(fn) { ports.add(fn); return () => ports.delete(fn); },
    files: {
      list: async (path) => {
        if (!me.answering) return new Promise(() => {});
        if (path.includes('nowhere')) throw Object.assign(new Error('ENOENT: no such folder'), { code: 'ENOENT' });
        return [...me.disk.keys()].filter((one) => one.startsWith(`${path}/`)).map((one) => ({ name: one.slice(path.length + 1), folder: false }));
      },
      makeFolder: async (path) => { me.folders.push(path); },
      // Enough of the rest for a few files, such as those through which `tmux` asks.
      read: async (path) => {
        if (!me.disk.has(path)) throw Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' });
        return me.disk.get(path);
      },
      write: async (path, data) => { me.disk.set(path, data); changed(path); },
      rename: async (from, to) => { me.disk.set(to, me.disk.get(from)); me.disk.delete(from); changed(to); },
      remove: async (path) => { me.disk.delete(path); changed(path); },
      watch(path, fn) { const one = { path, fn }; me.watches.add(one); return () => me.watches.delete(one); },
    },
    disk: new Map(),
    watches: new Set(),
  };
  return me;
}
