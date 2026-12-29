// Stand-ins for the parts that Controls meets, as canon/parts.md describes them, for its tests only.
// They work in Node too, where there is no desktop to draw.

export function standIns(more = {}) {
  const os = { calls: [] };
  os.records = records();
  const secrets = new Map([['ai', 's3cret-key-1234']]);
  os.permissions = {
    secrets: { set: (name, text) => secrets.set(name, text), get: (name) => secrets.get(name), names: () => [...secrets.keys()] },
    hide: (text) => [...secrets.values()].reduce((all, one) => all.replaceAll(one, `${one.slice(0, 4)}••••••••${one.slice(-4)}`), text),
  };
  os.starting = { now: { version: 'abc123', stage: 'Ready', ready: true }, state: () => os.starting.now };
  os.files = {
    workspace: { id: 'w', name: 'My workspace' },
    now: { saved: 'saved', why: null, at: null, progress: null, own: { safe: true, at: null }, words: { mark: 'saved', sentence: 'Saved in this browser, on this computer. You can close this tab.' } },
    state: () => os.files.now,
  };
  os.programs = programs(os);
  os.desktop = globalThis.document ? desktop(os) : bareDesktop(os);
  os.runtime = {
    addToPages: async (script) => { os.runtime.script = script; },
    /** As Runtime's `files.read`: bytes, or an Error with Node's code. */
    files: { kept: new Map(), read: async (path) => { const text = os.runtime.files.kept.get(path); if (text === undefined) throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' }); return new TextEncoder().encode(text); } },
  };
  return Object.assign(os, more);
}

function records() {
  const kinds = { apps: new Map(), programs: new Map(), windows: new Map(), questions: new Map(), activity: new Map() };
  const listeners = new Set();
  const say = (kind, id, record) => { for (const fn of [...listeners]) fn({ kind, id, record }); };
  let last = 0;
  const freeze = (value) => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
  const own = {
    all: (kind) => [...kinds[kind].values()],
    get: (kind, id) => kinds[kind].get(id),
    add(kind, fields) { const id = fields.id ?? `${kind[0]}${++last}`; const record = freeze({ ...structuredClone(fields), id }); kinds[kind].set(id, record); say(kind, id, record); return record; },
    change(kind, id, fields) { const record = freeze({ ...kinds[kind].get(id), ...structuredClone(fields) }); kinds[kind].set(id, record); say(kind, id, record); return record; },
    remove(kind, id) { kinds[kind].delete(id); say(kind, id, null); },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    log(fields) { return own.add('activity', fields); },
  };
  return own;
}

function programs(os) {
  const kept = new Map();
  const own = {
    print(id, text) { const one = kept.get(id) ?? { text: '', fns: new Set() }; kept.set(id, one); one.text += text; for (const fn of [...one.fns]) fn(text); },
    text: (id) => (kept.get(id)?.text ?? '').replace(/\x1b\[[?0-9;]*[a-zA-Z]/g, ''),
    onOutput(id, fn) { const one = kept.get(id) ?? { text: '', fns: new Set() }; kept.set(id, one); if (one.text) fn(one.text); one.fns.add(fn); return () => one.fns.delete(fn); },
    typed: [],
    type(id, text) { own.typed.push([id, text]); own.process?.(id)?.write(text); },
    guard: (promise) => promise,
    /** A program with its window, as `start` makes them. */
    start(app, { line } = {}) {
      const program = os.records.add('programs', { app, state: 'running', asked: false, since: Date.now(), pages: [], line });
      const window = os.desktop.open({ program: program.id });
      return { program: program.id, window };
    },
    /** What happens when the runtime says that a port is open. */
    serve(id, port, address, { extra = false } = {}) {
      const record = os.records.get('programs', id);
      os.records.change('programs', id, { pages: [...record.pages, { port, address }] });
      return os.desktop.show(id, port, address, extra);
    },
    end(id, exit, asked = false) { os.records.change('programs', id, { state: asked || exit === 0 ? 'stopped' : 'crashed', exit, asked, pages: [] }); },
  };
  return own;
}

function bareDesktop(os) {
  let layer = 0;
  return {
    usings: [],
    using(from, window) { this.usings.push([from.name ?? from.by, window]); },
    open: (shows) => os.records.add('windows', { shows, side: 'terminal', x: 0, y: 0, width: 640, height: 480, size: 'normal', layer: ++layer, loaded: false, errors: [] }).id,
    title(id) { const { shows } = os.records.get('windows', id); const program = os.records.get('programs', shows.program); return shows.screen ?? program?.line ?? os.records.get('apps', program?.app)?.name ?? 'Window'; },
    windowOf: (program, port) => os.records.all('windows').find((one) => one.shows.program === program && one.shows.port === port)?.id ?? null,
    screens: () => [{ name: 'files', title: 'Files', icon: '<svg/>' }, { name: 'settings', title: 'Settings', icon: '<svg/>' }],
    space: () => ({ x: 0, y: 0, width: 1200, height: 700, zoom: 1 }),
    element: () => null, frame: () => null, reload() {}, close: (id) => os.records.remove('windows', id),
  };
}

function desktop(os) {
  const own = bareDesktop(os);
  const parts = new Map();
  const { open } = own;
  const place = (id) => {
    const { x, y, width, height, layer, size, side } = os.records.get('windows', id);
    const { element, frame } = parts.get(id);
    Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, zIndex: layer, display: size === 'minimised' ? 'none' : '' });
    if (frame) frame.style.visibility = side === 'page' || os.records.get('windows', id).shows.port ? '' : 'hidden';
  };
  const drawers = {};
  Object.assign(own, {
    /** How a screen of this stand-in is drawn: `fn(element)`. */
    drawers,
    open(shows) {
      const id = open(shows);
      const count = os.records.all('windows').length;
      const element = document.createElement('section');
      element.className = 'window';
      element.innerHTML = '<header><b></b><button aria-label="Close"></button></header><div class="body"></div>';
      parts.set(id, { element, frame: null });
      os.records.change('windows', id, { x: 40 + 60 * (count % 8), y: 30 + 40 * (count % 6) });
      element.querySelector('b').textContent = own.title(id);
      element.querySelector('button').onclick = () => os.controls.do('close', { window: id }, { by: 'person' });
      if (shows.program && !shows.port) element.querySelector('.body').innerHTML = '<div class="xterm"><pre>made by xterm</pre></div>';
      if (shows.screen) drawers[shows.screen]?.(element.querySelector('.body'));
      document.querySelector('#desktop').append(element);
      place(id);
      return id;
    },
    show(program, port, address, extra) {
      const id = extra ? own.open({ program, port }) : own.windowOf(program);
      const part = parts.get(id);
      part.frame = document.createElement('iframe');
      part.frame.src = address;
      part.element.querySelector('.body').append(part.frame);
      place(id);
      return id;
    },
    element: (id) => parts.get(id)?.element ?? null,
    frame: (id) => parts.get(id)?.frame ?? null,
    reload(id) { os.records.change('windows', id, { loaded: false, errors: [] }); const { frame } = parts.get(id); frame.src = frame.src; },
    close(id) { parts.get(id)?.element.remove(); parts.delete(id); os.records.remove('windows', id); },
    /** What Desktop does with what pages tell. */
    listen() {
      own.news = [];
      os.controls.onPage((news) => {
        own.news.push(news);
        if (news.kind === 'loaded') {
          os.records.change('windows', news.window, { loaded: true });
          setTimeout(() => { if (parts.has(news.window)) { os.records.change('windows', news.window, { side: 'page' }); place(news.window); } }, 250);
        }
      });
    },
  });
  return own;
}
