// Simple stand-ins for the parts that Desktop meets, doing what canon/parts.md says and no more. Only for tests.
import { create } from '../index.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
const later = (ms) => new Promise((done) => setTimeout(done, ms));
const freeze = (record) => Object.freeze({ ...record });

function records() {
  const kinds = {}, values = new Map(), fns = new Set();
  let last = 0;
  const of = (kind) => (kinds[kind] ??= new Map());
  const tell = (event) => { for (const fn of [...fns]) fn(event); };
  const clean = (fields) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const self = {
    all: (kind) => [...of(kind).values()], get: (kind, id) => of(kind).get(id),
    add(kind, fields) { const id = fields.id ?? `${kind[0]}${++last}`; const record = freeze({ ...clean(fields), id }); of(kind).set(id, record); tell({ kind, id, record }); return record; },
    change(kind, id, fields) {
      const old = of(kind).get(id);
      if (!old) throw fail('not_found', `There is no ${id} in ${kind}`);
      if (fields.id !== undefined && fields.id !== id) throw fail('bad_input', 'An id stays');
      const record = freeze(clean({ ...old, ...fields }));
      if (same(record, old)) return old;
      of(kind).set(id, record); tell({ kind, id, record }); return record;
    },
    remove(kind, id) { if (of(kind).delete(id)) tell({ kind, id, record: null }); },
    on(fn) { fns.add(fn); return () => fns.delete(fn); },
    value: (name) => values.get(name),
    setValue(name, value) { if (same(values.get(name), value)) return; values.set(name, value); tell({ kind: 'values', id: name, record: value ?? null }); },
    log({ type, text, from, app, program, site }) {
      const top = self.all('activity').at(-1);
      if (top && top.text === text) return self.change('activity', top.id, { times: top.times + 1, at: Date.now() });
      return self.add('activity', clean({ type, text, from, app, program, site, at: Date.now(), times: 1 }));
    },
    snapshot() {
      const programs = self.all('programs').filter((one) => self.all('windows').some((win) => win.shows.program === one.id))
        .map(({ pages, ...one }) => ({ ...one, state: one.state === 'crashed' || one.state === 'stopped' ? one.state : 'stopped' }));
      return { apps: self.all('apps'), programs, activity: self.all('activity'), windows: self.all('windows').filter((win) => win.shows.port === undefined).map(({ loaded, errors, ...win }) => win), values: Object.fromEntries(values), last };
    },
    load(snapshot) {
      last = snapshot.last;
      for (const [name, value] of Object.entries(snapshot.values)) self.setValue(name, value);
      for (const kind of ['apps', 'programs', 'windows', 'activity']) for (const record of snapshot[kind]) self.add(kind, record);
    },
  };
  return self;
}

function controls(os) {
  const handlers = new Map(), pageFns = new Set(), log = [];
  let queue = Promise.resolve();
  window.addEventListener('message', (event) => {
    const from = event.data?.standIn;
    if (!from) return;
    const win = os.records.all('windows').find((one) => os.desktop.frame(one.id)?.contentWindow === event.source);
    if (win) for (const fn of pageFns) fn({ window: win.id, ...from });
  });
  return {
    log, actions: [],
    do(name, input = {}, from = { by: 'script' }) {
      log.push({ name, input, from });
      const go = async () => {
        try {
          const fn = handlers.get(name);
          if (!fn) throw fail('failed', `The stand-in has no action ${name}`);
          if (from.by !== 'person') os.desktop.using(from, input.window);
          return { ok: true, ...await fn(input, from, new AbortController().signal) };
        } catch (error) { if (!error.code) console.error(error); return { ok: false, code: error.code ?? 'failed', message: error.message }; }
      };
      const answer = queue.then(go);
      queue = answer;
      return answer;
    },
    handle(name, fn) { handlers.set(name, fn); },
    onPage(fn) { pageFns.add(fn); return () => pageFns.delete(fn); },
  };
}

/** Programs that do what a test tells them. A shell that prints what is typed. */
function programs(os) {
  const kept = new Map(), outs = new Map(), signs = new Set(), listening = new Map(), sizes = new Map(), typed = [];
  let port = 4000;
  const self = {
    kept, sizes, typed, signs,
    print(id, text) { kept.set(id, (kept.get(id) ?? '') + text); for (const fn of outs.get(id) ?? []) fn(text); },
    start(app, { args = [], line, instead } = {}) {
      const { id } = os.records.add('programs', { app, state: 'starting', asked: false, since: Date.now(), pages: [], line, args });
      const window = os.desktop.open({ program: id }, { instead });
      setTimeout(() => {
        if (os.records.get('programs', id)?.state !== 'starting') return;
        os.records.change('programs', id, { state: 'running', since: Date.now() });
        if (app === 'terminal' && !line) self.print(id, '\x1b]0;~\x07\x1b[36m~\x1b[0m\r\n\x1b[32m❯\x1b[0m ');
        if (app === 'hello') { self.print(id, 'Hello is listening\r\n'); self.serve(id, ++port); }
      }, 30);
      return { program: id, window };
    },
    startAgain(id) { const { app, line } = os.records.get('programs', id); return self.start(app, { line, instead: os.desktop.windowOf(id) }); },
    serve(id, at, path = '') { os.records.change('programs', id, { pages: [...os.records.get('programs', id).pages, { port: at, address: `${window.PAGES}/${at}/${path}` }] }); },
    unserve(id, at) { os.records.change('programs', id, { pages: os.records.get('programs', id).pages.filter((one) => one.port !== at) }); },
    end(id, exit, { asked = false, why } = {}) { os.records.change('programs', id, { state: exit && !asked ? 'crashed' : 'stopped', asked, exit, why, pages: [], since: Date.now() }); },
    async stop(id) { os.records.change('programs', id, { state: 'stopping', asked: true }); await later(50); self.end(id, 143, { asked: true }); },
    onType(id, fn) { listening.set(id, fn); return () => listening.delete(id); },
    type(id, text) { listening.get(id)?.(); typed.push([id, text]); self.print(id, text.replaceAll('\r', '\r\n')); },
    resize(id, size) { sizes.set(id, size); },
    onOutput(id, fn) { if (kept.get(id)) fn(kept.get(id)); (outs.get(id) ?? outs.set(id, new Set()).get(id)).add(fn); return () => outs.get(id).delete(fn); },
    text: (id) => (kept.get(id) ?? '').replace(/\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[a-zA-Z]/g, ''),
    isSignIn: (address) => [...new URL(address).searchParams.values()].some((value) => /^https?:\/\/(localhost|127\.0\.0\.1):\d+/.test(value)),
    onSignIn(fn) { signs.add(fn); return () => signs.delete(fn); },
    async finishSignIn(id, text) {
      self.finished = text;
      if (text.includes('bad')) throw fail('failed', 'The program answered: 400, state is missing'); },
  };
  return self;
}

export function make(snapshot) {
  const os = {};
  os.records = records();
  os.permissions = { hide: (text) => String(text).replaceAll('sk-secret-123', '••••') };
  os.links = new Set(); os.wrongs = new Set();
  const tree = { '/home/me': [{ name: 'notes.txt', folder: false }, { name: 'shop', folder: true }, { name: '.bashrc', folder: false }], '/home/me/shop': [{ name: 'server.js', folder: false }, { name: 'node_modules', folder: true }] };
  os.runtime = {
    onLink(fn) { os.links.add(fn); return () => os.links.delete(fn); }, onPageError(fn) { os.wrongs.add(fn); return () => os.wrongs.delete(fn); },
    files: { list: async (path) => tree[path] ?? [], read: async (path) => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#7ab35a"/><circle cx="20" cy="20" r="9" fill="#fff"/></svg>`) },
  };
  const startFns = new Set(), fileFns = new Set();
  let stage = { version: 'test', stage: 'Getting ready', ready: false };
  os.starting = { state: () => stage, on(fn) { startFns.add(fn); return () => startFns.delete(fn); }, set(to) { stage = { ...stage, ...to }; for (const fn of startFns) fn(stage); } };
  let saved = { saved: 'saved', why: null, at: Date.now(), typed: [], bytes: null, savedBytes: null, waits: [], unsaved: null };
  const spaces = [{ id: 'one', name: 'My workspace' }];
  // Files says how saving stands in its own words. These are made up, and unlike any that Desktop could make by itself.
  const worded = (now) => {
    const mark = now.saved === 'not saved' ? 'Not saved' : now.typed?.length ? `${now.typed.length} file${now.typed.length > 1 ? 's' : ''} to save` : { saving: 'Saving', 'without packages': 'Saved without packages', saved: 'Saved' }[now.saved];
    return { mark, sentence: `Files says: ${mark}.` };
  };
  saved.words = worded(saved);
  os.files = { state: () => saved, on(fn) { fileFns.add(fn); return () => fileFns.delete(fn); }, set(to) { saved = { ...saved, ...to }; saved.words = to.words ?? worded(saved); for (const fn of fileFns) fn(); }, shown: [], async tryAgain() {}, downloadUnsaved() {}, show(path) { os.files.shown.push(path); }, workspace: { id: 'one', name: 'My workspace' }, workspaces: { spaces, list: async () => spaces } };
  os.apps = { newer: async (id) => (id === 'node-red' ? '4.2.0' : null), room: async (id) => { if (id === 'node-red') await later(900); return { code: '2 MB', data: id === 'hello' ? null : '30 kB', places: id === 'canon' ? ['.local/share/canon-app'] : [] }; } };
  os.controls = controls(os);
  os.programs = programs(os);
  os.desktop = create(os);
  os.desktop.begin();
  for (const [name, about] of [['store', 'Get more apps, and look after them'], ['files', 'Everything that is kept here'], ['settings', 'What belongs to the whole workspace'], ['assistant', 'An AI that works here with you'], ['welcome', 'What this is']])
    os.desktop.screen(name, { title: name[0].toUpperCase() + name.slice(1), about, icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 7h16v12H4z"/><path d="M8 7V4h8v3"/></svg>',
      draw(element, what) {
        element.innerHTML = '<div style="padding:20px"><h1></h1><p class="muted">A stand-in for another part’s screen.</p><p><button class="primary">Main button</button> <button>Other button</button></p><input placeholder="A field"></div>';
        element.querySelector('h1').textContent = what ? `${name}: ${what}` : name;
        window.drawn = [...(window.drawn ?? []), [name, what]];
        return () => { window.undrawn = [...(window.undrawn ?? []), name]; };
      } });
  os.controls.handle('answer', async ({ question, allow }) => { os.answered = [...(os.answered ?? []), [question, allow, os.records.get('questions', question).ticked]]; os.records.remove('questions', question); return {}; });
  os.controls.handle('run', async ({ command }) => { const { program, window } = os.programs.start('terminal', { line: command }); return { window, program }; });
  os.controls.handle('stop', async ({ program }) => { os.programs.stop(program); return { state: 'stopping' }; });
  os.controls.handle('start_again', async ({ program }) => os.programs.startAgain(program));
  os.controls.handle('uninstall', async ({ app }) => { os.records.remove('apps', app); return {}; });
  os.controls.handle('install', async () => ({ app: 'x' }));
  os.controls.handle('reload', async ({ window: id }) => { os.desktop.reload(id); return {}; });
  if (snapshot) os.records.load(snapshot);
  else for (const app of [
    { id: 'terminal', name: 'Terminal', about: 'A command line', source: 'built-in' }, { id: 'hello', name: 'Hello', about: 'A small web server', source: 'built-in', serves: true },
    { id: 'sheep', name: 'Sheep', about: 'A small game for when you need a break', icon: '/home/me/apps/sheep/icon.svg', width: 720, height: 560 },
    { id: 'node-red', name: 'Node-RED', about: 'Connect services', source: 'npm:node-red' }, { id: 'weather', name: 'Weather', about: 'Needs a key', wants: [{ name: 'KEY', about: 'A key', secret: true }], settings: {} },
  ]) os.records.add('apps', { ...app, settings: app.settings ?? {}, allowed: [], extraArgs: [] });
  return os;
}

window.PAGES = new URLSearchParams(location.search).get('pages');
const saved = sessionStorage.getItem('snapshot');
window.os = make(saved && JSON.parse(saved));
window.act = (name, input, from) => window.os.controls.do(name, input, from ?? { by: 'person' });
window.os.starting.set({ ready: true, stage: 'Ready' });
// `bringBack` comes at once after `ready`, as Starting does it. A line that served a page serves it again a moment later.
if (saved) for (const one of window.os.records.all('programs')) if (one.state === 'stopped') {
  const next = window.os.programs.start(one.app, { line: one.line, instead: window.os.desktop.windowOf(one.id) });
  if (one.line) setTimeout(() => window.os.programs.serve(next.program, 3000), 1500);
}
