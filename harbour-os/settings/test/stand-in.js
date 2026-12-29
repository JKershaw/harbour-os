// Stand-ins for the other parts, as canon/parts.md describes them. Used by the tests only.

const copyHolds = (kind) => ({
  files: 1204, bytes: 4_000_000, apps: ['Claude Code', 'Weather'],
  left: kind === 'own' ? ['Canon', 'shop'] : [], leftBytes: kind === 'own' ? 119_000_000 : 0,
  connect: ['GitHub', 'the key of the Assistant'], keysIn: ['/home/me/notes/key.txt'],
});

export function standIn(document_ = globalThis.document) {
  const listeners = new Set();
  const log = [];
  const tables = {
    apps: [
      { id: 'terminal', name: 'Terminal', allowed: [], settings: {}, wants: [] },
      { id: 'claude-code', name: 'Claude Code', source: 'npm:@anthropic-ai/claude-code@2.1.112', allowed: [], settings: {}, wants: [{ name: 'ANTHROPIC_API_KEY', secret: true, optional: true }] },
      { id: 'hello', name: 'Hello', allowed: [], settings: {}, wants: [] },
      {
        id: 'weather', name: 'Weather', allowed: [], settings: { WEATHER_KEY: { secret: true } },
        wants: [{ name: 'WEATHER_KEY', about: 'A key for the weather service', secret: true }, { name: 'CITY', about: 'Where you are' }],
      },
    ],
  };
  const records = {
    all: (kind) => structuredClone(tables[kind] ?? []),
    get: (kind, id) => structuredClone((tables[kind] ?? []).find((one) => one.id === id)),
    change(kind, id, fields) {
      const one = tables[kind].find((r) => r.id === id);
      Object.assign(one, fields);
      for (const fn of listeners) fn({ kind, id, record: one });
    },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  tables.programs = [];

  const kept = new Map([['app:weather:WEATHER_KEY', 'wk_1234567890abcdef'], ['ai', 'sk-ant-api03-zzzzzzzzzzzzzzzzQwEr']]);
  const secrets = {
    get: async (name) => kept.get(name),
    set: async (name, text) => { kept.set(name, text); },
    remove: async (name) => { kept.delete(name); },
    names: async () => [...kept.keys()],
    drop: async (workspace) => { log.push(['drop', workspace]); },
    clear: async () => kept.clear(),
  };

  let questions = null;
  const githubListeners = new Set();
  let account = null;
  const now = (name, token) => { account = name; if (token) kept.set('github', token); else kept.delete('github'); for (const fn of githubListeners) fn(github.state()); };
  let may = [{ project: 'ada/garden', send: false }, { project: 'ada/engine', send: true }];
  const github = {
    git: async () => structuredClone(may),
    takeBack: async (project) => { log.push(['takeBack', project]); may = may.filter((one) => one.project !== project); records.change('apps', 'hello', {}); },
    state: () => ({ account, app: !new URLSearchParams(globalThis.location?.search).has('noapp') }),
    on: (fn) => { githubListeners.add(fn); return () => githubListeners.delete(fn); },
    /** GitHub's page: `finish` ends it, with an error if somebody said no there. */
    connect(how = {}) {
      log.push(['connect', how]);
      return new Promise((resolve, reject) => { github.finish = (error) => { if (error) reject(new Error(error)); else { now('ada', 'ghu_0123456789abcdWXYZ'); resolve(); } }; });
    },
    async useToken(token) {
      if (!token.includes('good')) throw new Error(`GitHub doesn’t accept ${token}.`);
      now('ada', token);
    },
    async disconnect() {
      now(null);
      for (const app of records.all('apps')) records.change('apps', app.id, { allowed: [] });
    },
  };
  const siteListeners = new Set();
  const kept_sites = { choice: 'only', only: [{ host: 'api.anthropic.com', apps: ['Claude Code'] }], except: [], server: ['github.com'], owner: false };
  const sites = {
    state: () => structuredClone(kept_sites),
    on: (fn) => { siteListeners.add(fn); return () => siteListeners.delete(fn); },
    hosts: async () => kept_sites.only.map((one) => one.host),
    async set({ choice, only, except }) {
      log.push(['sites.set', choice, only, except]);
      const names = [...(only ?? []), ...(except ?? [])];
      if (names.some((name) => !/^[a-z0-9.-]+$/.test(name))) throw new Error('A site is written as its name.');
      if (choice) kept_sites.choice = choice;
      if (only) kept_sites.only = only.map((host) => ({ host, apps: kept_sites.only.find((one) => one.host === host)?.apps ?? [] }));
      if (except) kept_sites.except = except;
      for (const fn of siteListeners) fn(sites.state());
    },
    /** For the tests: what the server or a question would change. */
    pretend(more) { Object.assign(kept_sites, more); for (const fn of siteListeners) fn(sites.state()); },
  };

  const permissions = {
    secrets,
    github,
    sites,
    hide: (text) => [...kept.values()].reduce((all, value) => all.split(value).join('••••'), String(text)),
    async allow(app, name, yes) {
      const record = records.get('apps', app);
      const allowed = record.allowed.filter((one) => one.id !== name);
      if (yes) allowed.push({ id: name, text: 'Use your GitHub account' });
      records.change('apps', app, { allowed });
    },
    ask({ app, text }, { signal } = {}) {
      log.push(['ask', app, text]);
      return new Promise((resolve, reject) => {
        const panel = document_.createElement('div');
        panel.className = 'question';
        panel.append(text);
        for (const [label, allow] of [['Allow', true], ['Not now', false]]) {
          const button = document_.createElement('button');
          button.textContent = label;
          button.dataset.person = 'answer';
          button.onclick = () => { panel.remove(); resolve({ allow, ticked: false }); };
          panel.append(button);
        }
        signal?.addEventListener('abort', () => { panel.remove(); reject(Object.assign(new Error('gone'), { code: 'ended' })); });
        questions = panel;
        document_.body.append(panel);
      });
    },
  };

  let look = 'system';
  const screens = {};
  const desktop = {
    look(value) {
      if (value === undefined) return look;
      look = value;
      const dark = value === 'dark' || (value === 'system' && globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
      if (document_) document_.documentElement.dataset.look = dark ? 'dark' : 'light';
      return look;
    },
    layout(value) {
      const chosen = value ?? globalThis.localStorage?.getItem('harbour-os-3-layout') ?? 'automatic';
      if (value === undefined) return { chosen, now: chosen === 'automatic' ? 'desktop' : chosen };
      globalThis.localStorage?.setItem('harbour-os-3-layout', value);
      log.push(['layout', value]);
      return undefined;
    },
    screen: (name, spec) => { screens[name] = spec; },
  };

  const filesListeners = new Set();
  const told = () => { for (const fn of filesListeners) fn(); };
  let spaces = [
    { id: 'main', name: 'My workspace', bytes: 48_300_000, files: 1204, apps: ['Terminal', 'Hello', 'Weather'], opened: Date.now(), saved: Date.now(), whole: true, running: ['Terminal', 'Hello'], open: 'here' },
    { id: 'garden', name: 'Garden', bytes: 2_100, files: 3, apps: ['Terminal'], opened: Date.now() - 4 * 864e5, saved: Date.now() - 4 * 864e5, whole: false, running: [], open: null },
    { id: 'other', name: 'A rather long name for a workspace that somebody else uses', bytes: 900_000_000, files: 52_000, apps: ['Terminal', 'Hello'], opened: Date.now() - 864e5, open: 'elsewhere' },
  ];
  let saving = { saved: 'saved', why: null, at: Date.now(), typed: [], bytes: 48_300_000, savedBytes: 48_300_000, waits: [], unsaved: null };
  const files = {
    state: () => structuredClone(saving),
    /** For the tests: what saving would change. */
    pretend(more) { Object.assign(saving, more); told(); },
    on: (fn) => { filesListeners.add(fn); return () => filesListeners.delete(fn); },
    persisted: async () => true,
    workspace: { id: 'main', name: 'My workspace' },
    workspaces: {
      list: async () => structuredClone(spaces),
      make: async (name) => { log.push(['make', name]); spaces.push({ id: 'new', name, bytes: 0, files: 0, apps: [], open: null }); told(); },
      open: async (id) => { log.push(['open', id]); },
      rename: async (id, name) => { log.push(['rename', id, name]); spaces.find((one) => one.id === id).name = name; told(); },
      remove: async (id) => { log.push(['remove', id]); spaces = spaces.filter((one) => one.id !== id); told(); },
      erase: async () => { log.push(['erase']); },
      duplicate: async (id) => {
        log.push(['duplicate', id]);
        const one = spaces.find((space) => space.id === id);
        if (one.bytes > 500_000_000) throw new Error('There isn’t room for a copy of it.');
        spaces.push({ ...one, id: `${id}-copy`, name: `${one.name} copy`, open: null });
        told();
      },
      whatIsIn: async ({ kind }) => copyHolds(kind),
      read: async (blob) => {
        if (blob.name.startsWith('unreadable')) throw new Error('This isn’t a workspace file.');
        return copyHolds('own');
      },
      download: async ({ kind, onStage }) => {
        log.push(['download', kind]);
        for (let i = 1; i <= 4; i += 1) {
          onStage('Adding files', i * 300, 1204);
          await new Promise((done) => setTimeout(done, 100));
        }
        return { name: 'My workspace 2026-12-28.zip', bytes: 4_000_000 };
      },
      bringBack: async (blob, { instead, onStage }) => {
        log.push(['bringBack', blob.name, instead]);
        onStage('Reading the file');
        if (blob.name.startsWith('bad')) throw new Error('This isn’t a workspace file.');
      },
    },
  };

  const apps = {
    list: async () => [
      { name: 'Claude Code', sites: [], good_for: ['files', 'jobs', 'checking'], signed_in: ['ANTHROPIC_API_KEY', '/home/me/.claude/.credentials.json'] },
      { name: 'Pi', sites: [], good_for: ['files', 'jobs', 'checking'], signed_in: ['OPENROUTER_API_KEY'] },
      { name: 'Kimi Code', sites: [], good_for: ['files', 'jobs', 'checking'], signed_in: [] },
    ],
    tried: async () => [{ name: 'Kimi Code', source: 'npm:@moonshot-ai/kimi-code@2.11.0', starts: false, why: 'It needs machine code', instead: 'Use Pi.' }],
    async change(id, { settings = {}, extraArgs }) {
      log.push(['apps.change', id, settings, extraArgs]);
      const record = records.get('apps', id);
      for (const [name, value] of Object.entries(settings)) {
        if (value === '' || value === null) delete record.settings[name];
        else record.settings[name] = value;
      }
      records.change('apps', id, { settings: record.settings });
      return { restart: ['p1'] };
    },
  };

  /** The files the runtime has, by path. */
  const disk = new Map();
  const runtime = {
    files: {
      makeFolder: async () => {},
      write: async (path, data) => { disk.set(path, new TextDecoder().decode(data)); },
      list: async (folder) => [...disk.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => ({ name: path.slice(folder.length + 1).split('/')[0], folder: false })),
    },
  };

  const panel = (text) => ({
    panel(element) {
      const p = element.ownerDocument.createElement('p');
      p.className = 'muted';
      p.textContent = text;
      const field = element.ownerDocument.createElement('button');
      field.textContent = 'Its own button';
      field.dataset.person = 'panel';
      element.append(p, field);
      return () => { p.remove(); field.remove(); };
    },
  });

  const handlers = {
    open: async (input) => { log.push(['open-screen', input]); return {}; },
    install: async ({ source }) => { log.push(['install-app', source]); return {}; },
    run: async ({ command }) => { log.push(['run', command]); return { window: 'w9', program: 'p9', ended: true, exit: 0, text: 'ready' }; },
  };
  const controls = {
    handle: (name, fn) => { handlers[name] = fn; },
    async do(name, input, from) {
      try {
        return { ok: true, ...(await handlers[name](input, from)) };
      } catch (error) {
        return { ok: false, code: error.code, message: error.message };
      }
    },
  };

  let restarts = 0;
  const starting = {
    state: () => ({ version: 'a1b2c3d4', stage: '', ready: true }),
    relay: async () => (new URLSearchParams(globalThis.location?.search).has('norelay') ? [] : ['github.com']),
    on: () => () => {},
    installer: async () => ({ prompt: async () => { log.push(['install']); } }),
    restart: async ({ unsaved }) => {
      restarts += 1;
      log.push(['restart', unsaved]);
      if (restarts === 1) throw new Error('The disk is full.');
    },
  };

  let said = { service: 'signed_out', small: 'missing', why: 'It hasn’t been downloaded yet.' };
  let who = null;
  return {
    records, permissions, desktop, files, apps, controls, starting, runtime, disk, screens, log, kept,
    /** For the tests: what the Assistant and Outside would say. */
    pretend({ assistant, outside }) { if (assistant) said = assistant; if (outside !== undefined) who = outside; },
    assistant: Object.assign(panel('(Here the Assistant draws its form: service, model, key and limit.)'), {
      ready: async () => structuredClone(said),
      ask: async (which) => {
        if (which !== 'service' && which !== 'small') throw new Error(`ask(which) takes service or small, not ${which}`);
        if (said[which] !== 'ready') throw new Error(`${which} isn’t ready`);
        log.push(['ask', which]);
        return which === 'service' ? { ok: true, text: 'ready' } : { ok: false, why: 'The graphics card stopped.' };
      },
    }),
    outside: Object.assign(panel('(Here Outside draws its two commands and the Connect button.)'), { who: () => who }),
    question: () => questions,
  };
}
