// A simple stand-in for the other parts of Harbour OS, for trying Apps. It does what canon/parts.md says of them, and little more.
// Runtime is the real one.
import { create, start } from '/real-runtime.js';

const HOME = '/home/me';
const err = (code, message, more) => Object.assign(new Error(message), { code, ...more });
const on = (set) => (fn) => { set.add(fn); return () => set.delete(fn); };

export async function makeOs() {
  const os = { apps: null };

  // --- Records
  const kinds = { apps: new Map(), programs: new Map(), windows: new Map(), questions: new Map(), activity: new Map() };
  const values = new Map();
  const heard = new Set();
  let count = 0;
  const freeze = (value) => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
  const copy = (value) => freeze(JSON.parse(JSON.stringify(value)));
  const tell = (kind, id, record) => { for (const fn of [...heard]) fn({ kind, id, record }); };
  os.records = {
    all: (kind) => [...kinds[kind].values()],
    get: (kind, id) => kinds[kind].get(id),
    add(kind, fields) { const id = fields.id ?? `${kind[0]}${(count += 1)}`; const record = copy({ ...fields, id }); kinds[kind].set(id, record); tell(kind, id, record); return record; },
    change(kind, id, fields) { if (!kinds[kind].has(id)) throw err('not_found', `no ${kind} ${id}`); const record = copy({ ...kinds[kind].get(id), ...fields }); kinds[kind].set(id, record); tell(kind, id, record); return record; },
    remove(kind, id) { kinds[kind].delete(id); tell(kind, id, null); },
    on: on(heard),
    value: (name) => values.get(name),
    setValue(name, value) { values.set(name, copy(value)); tell('values', name, value); },
    log(line) { os.records.add('activity', { ...line, at: Date.now(), times: 1 }); },
  };

  // --- Controls
  const handlers = new Map();
  os.controls = {
    actions: [],
    handle(name, fn) { handlers.set(name, fn); return () => handlers.delete(name); },
    async do(name, input = {}, from = { by: 'script' }, { signal } = {}) {
      const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== null));
      try {
        if (!handlers.has(name)) throw err('bad_input', `There is no action ${name}`);
        return { ok: true, ...(await handlers.get(name)(given, from, signal)) };
      } catch (error) {
        if (!error.code) console.error(error);
        const { code = 'failed', message, ...more } = error;
        return { ok: false, code, message, ...(more.question ? { question: more.question } : {}) };
      }
    },
  };

  // --- Permissions
  const secrets = new Map();
  os.permissions = {
    answers: [],
    ask({ app, text, for: program, box }, { signal } = {}) {
      return new Promise((done, fail) => {
        const { id } = os.records.add('questions', { app, text, for: program, box });
        const bar = Object.assign(document.createElement('div'), { className: 'question' });
        bar.append(text, ' ');
        const end = (fn, value) => { os.records.remove('questions', id); bar.remove(); fn(value); };
        for (const [label, allow] of [['Allow', true], ['Not now', false]]) {
          const button = Object.assign(document.createElement('button'), { textContent: label, onclick: () => end(done, { allow, ticked: false }) });
          button.dataset.person = 'answer';
          bar.append(button);
        }
        document.body.append(bar);
        signal?.addEventListener('abort', () => end(fail, err('ended', 'gone')));
      });
    },
    /** The projects on GitHub that `git` may read, which is kept for the whole workspace and by no app. */
    git: new Set(),
    allow(app, name, yes) {
      if (name.startsWith('git:')) return void os.permissions.git[yes ? 'add' : 'delete'](name.slice(4));
      const now = os.records.get('apps', app).allowed.filter((one) => one.id !== name);
      os.records.change('apps', app, { allowed: yes ? [...now, { id: name, text: name === 'github' ? 'Use your GitHub account' : name }] : now });
    },
    async env(app) {
      const all = {};
      for (const [name, value] of Object.entries(os.records.get('apps', app).settings)) all[name] = value?.secret ? secrets.get(`app:${app}:${name}`) : value;
      return all;
    },
    secrets: { get: async (name) => secrets.get(name), set: async (name, text) => { secrets.set(name, text); }, remove: async (name) => { secrets.delete(name); }, names: async () => [...secrets.keys()] },
    hide: (text) => text,
    github: {
      now: { account: null, app: true }, list: [], heard: new Set(),
      state: () => os.permissions.github.now, on: (fn) => on(os.permissions.github.heard)(fn),
      async connect() { os.permissions.github.set('ada'); },
      set(account) { os.permissions.github.now = { account, app: true }; secrets.set('github', 'ghu_pretend'); for (const fn of os.permissions.github.heard) fn(os.permissions.github.now); },
      projects: async () => os.permissions.github.list,
    },
  };

  // --- Runtime
  // The real one. It is there from the start, and does nothing before.
  const runtime = create(os);
  os.runtime = {
    start: () => start(os, runtime),
    run: (what) => runtime.run(what),
    onPort: runtime.onPort,
    files: runtime.files,
  };

  // --- Programs
  const live = new Map();
  let port = 4000;
  async function begin(program, app, args = []) {
    const { start, extraArgs } = os.records.get('apps', app);
    const mine = { text: '', port: (port += 1) };
    const env = { ...(await os.permissions.env(app)), PORT: String(mine.port) };
    os.records.change('programs', program, { state: 'starting' });
    const box = document.getElementById(`out-${program}`);
    const running = await os.runtime.run({ command: start.command, args: [...start.args, ...extraArgs, ...args], folder: start.folder, env, size: { cols: 100, rows: 30 } });
    mine.running = running;
    live.set(program, mine);
    running.onOutput((piece) => { mine.text += piece; if (box) box.textContent = mine.text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').slice(-3000); });
    os.records.change('programs', program, { state: 'running' });
    running.ended.then(({ code }) => {
      const { asked } = os.records.get('programs', program);
      os.records.change('programs', program, { state: asked || code === 0 ? 'stopped' : 'crashed', exit: code, pages: [] });
    });
  }
  os.runtime.onPort(({ port: which, open, address }) => {
    const [program] = [...live].find(([, one]) => one.port === which) ?? [];
    if (!program || !open) return;
    os.records.change('programs', program, { pages: [{ port: which, address }] });
    os.records.change('apps', os.records.get('programs', program).app, { serves: true });
    const at = document.getElementById(`win-${program}`);
    if (at) { const frame = Object.assign(document.createElement('iframe'), { src: address }); at.querySelector('iframe')?.remove(); at.append(frame); }
  });
  os.programs = {
    guard: (promise) => promise,
    text: (id) => live.get(id)?.text ?? '',
    start(app, { args } = {}) {
      const program = os.records.add('programs', { app, state: 'starting', asked: false, pages: [], since: Date.now() }).id;
      const window = os.desktop.open({ program });
      begin(program, app, args);
      return { program, window };
    },
    startAgain(id) {
      const { app } = os.records.get('programs', id);
      const window = os.records.all('windows').find((one) => one.shows.program === id);
      if (window) os.desktop.close(window.id);
      return os.programs.start(app);
    },
    async stop(id) {
      os.records.change('programs', id, { asked: true, state: 'stopping' });
      await live.get(id).running.ask();
      await live.get(id).running.ended;
    },
  };

  // --- Desktop
  const screens = new Map();
  const drawn = new Map();
  const area = document.getElementById('desktop');
  function show(id, shows) {
    let element = document.getElementById(`w-${id}`);
    if (!element) { element = Object.assign(document.createElement('div'), { id: `w-${id}`, className: 'window' }); area.append(element); }
    drawn.get(id)?.();
    if (shows.screen) {
      // As in Desktop, a window keeps its place for a screen.
      if (!element.querySelector(':scope > .body:not([id])')) element.innerHTML = '<header></header><div class="body"></div>';
      element.firstChild.textContent = screens.get(shows.screen).title;
      drawn.set(id, screens.get(shows.screen).draw(element.lastChild, shows.about));
    } else {
      element.innerHTML = `<header>${shows.program}</header><div class="body" id="win-${shows.program}"><pre id="out-${shows.program}"></pre></div>`;
    }
  }
  os.desktop = {
    screen(name, screen) { screens.set(name, screen); },
    open(shows, { instead } = {}) {
      const id = instead ? os.records.change('windows', instead, { shows }).id : os.records.add('windows', { shows, layer: 1 }).id;
      show(id, shows);
      return id;
    },
    close(id) { drawn.get(id)?.(); drawn.delete(id); document.getElementById(`w-${id}`)?.remove(); os.records.remove('windows', id); },
    // The real Desktop draws a menu and a question. Here it is enough to know that they were asked for.
    asked: [],
    appMenu(app, at) { os.desktop.asked.push(['menu', app, at]); },
    askUninstall(app, at) { os.desktop.asked.push(['uninstall', app, at]); },
    notices: [],
    notice(one) { os.desktop.notices.push(one); return () => { os.desktop.notices = os.desktop.notices.filter((other) => other !== one); }; },
  };
  os.controls.handle('open', async ({ app, screen, about }) => {
    if (app) {
      const record = os.records.get('apps', app);
      if (!record) throw err('not_found', `There is no app called ${app}.`);
      const lacks = record.wants.some((want) => !want.optional && !record.settings[want.name]);
      if (!lacks) return os.programs.start(app);
      screen = 'store';
      about = app;
    }
    if (!screens.has(screen)) throw err('not_found', `There is no screen called ${screen}.`);
    const old = os.records.all('windows').find((one) => one.shows.screen === screen);
    if (old && old.shows.about === about) return { window: old.id, program: null, was_open: true };
    return { window: os.desktop.open({ screen, about }, { instead: old?.id }), program: null, was_open: Boolean(old) };
  });
  os.controls.handle('run', async ({ command, folder }) => { os.ran = { command, folder }; return { window: 'w', program: 'p' }; });
  os.controls.handle('start_again', async ({ program }) => os.programs.startAgain(program));
  os.controls.handle('change', async ({ app, settings, extraArgs }) => ({ restart: await os.apps.change(app, { settings, extraArgs }) }));
  return os;
}
