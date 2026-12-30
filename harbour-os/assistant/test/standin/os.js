// A stand-in for the rest of the desktop: only what canon/parts.md says the Assistant may use.
export function standinOs() {
  const kept = JSON.parse(localStorage.getItem('standin') ?? 'null') ?? { values: {}, tables: {} };
  const tables = {
    apps: { terminal: { id: 'terminal', name: 'Terminal' }, hello: { id: 'hello', name: 'Hello', about: 'A small web server' }, sheep: { id: 'sheep', name: 'Sheep' } },
    windows: { w9: { id: 'w9', shows: { screen: 'assistant' } } }, programs: {}, questions: {}, ...kept.tables,
  };
  tables.questions = {};
  const values = kept.values;
  const watchers = new Set();
  const persist = () => localStorage.setItem('standin', JSON.stringify({ values, tables }));
  const changed = (kind, id) => { persist(); for (const fn of [...watchers]) fn({ kind, id, record: tables[kind]?.[id] ?? null }); };
  const records = {
    all: (kind) => Object.values(tables[kind] ?? {}),
    get: (kind, id) => tables[kind]?.[id],
    put(kind, record) { (tables[kind] ??= {})[record.id] = record; changed(kind, record.id); },
    remove(kind, id) { delete tables[kind][id]; changed(kind, id); },
    on(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    value: (name) => values[name] && Object.freeze(structuredClone(values[name])),
    setValue(name, value) { values[name] = structuredClone(value); changed('value', name); },
  };

  const log = [];
  const files = { '/home/me/notes.txt': 'water the plants' };
  const asked = new Map(); // source -> 'waiting' | 'allowed' | 'no'
  const text = (description, extra = {}, required = []) => ({ type: 'object', properties: { ...extra }, required });
  const S = { type: 'string' };
  const actions = [
    ['open', { app: S, screen: S }], ['run', { command: S, seconds: { type: 'number' } }, ['command']], ['look', { window: S }], ['use', { handle: S, text: S }, ['handle']],
    ['read_file', { path: S }, ['path']], ['write_file', { path: S, text: S }, ['path', 'text']], ['install', { source: S }, ['source']], ['change', { look: S }],
    ['close', { window: S, finished: { type: 'boolean' } }], ['wait', { program: S, for: S }], ['answer', { question: S, allow: { type: 'boolean' } }],
  ].map(([name, properties, required]) => ({ name, description: `Stand-in for ${name}.`, input: text('', properties, required), changes: true }));

  async function perform(name, input, signal) {
    await new Promise((r) => setTimeout(r, window.slow ?? 40));
    switch (name) {
      case 'open': return input.app && !tables.apps[input.app] ? { ok: false, code: 'not_found', message: `There is no app called \`${input.app}\`.` } : { ok: true, window: 'w1', program: input.app ? 'p1' : null, was_open: false };
      case 'run': return { ok: true, window: 'w2', program: 'p2', ended: true, exit: input.command.includes('nothing') ? 2 : 0, text: 'hello\n' };
      case 'look': return { ok: true, text: '# Settings\nLook', things: [{ handle: 'h1', kind: 'button', name: 'Allow', value: '' }], errors: [] };
      case 'use': return { ok: true, text: 'done' };
      case 'read_file': return input.path in files ? { ok: true, text: files[input.path] } : { ok: false, code: 'not_found', message: `There is no file ${input.path}.` };
      case 'write_file': files[input.path] = input.text; return { ok: true };
      case 'install': {
        if (asked.get(input.source) === 'no') return { ok: false, code: 'not_allowed', message: 'The person said Not now.' };
        if (asked.get(input.source) === 'allowed') return { ok: true, app: 'json-server' };
        if (!asked.has(input.source)) records.put('questions', { id: 'q1', app: input.source, text: `Install ${input.source.slice(4)} from npm?` });
        asked.set(input.source, 'waiting');
        await new Promise((r) => { const t = setTimeout(r, 300); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }); });
        return { ok: false, code: 'waiting', message: 'Waiting for the person.', question: 'q1' };
      }
      default: return { ok: true };
    }
  }

  const secrets = {
    get: async (name) => localStorage.getItem(`secret-${name}`) ?? undefined,
    set: async (name, value) => localStorage.setItem(`secret-${name}`, value),
    remove: async (name) => localStorage.removeItem(`secret-${name}`),
  };
  return {
    records,
    log,
    answer(allow) {
      const q = records.all('questions')[0];
      asked.set(q.app, allow ? 'allowed' : 'no');
      records.remove('questions', q.id);
    },
    permissions: { secrets, hide: (s) => { const k = localStorage.getItem('secret-ai'); return k ? s.split(k).join('••••') : s; } },
    controls: {
      actions,
      async do(name, input, from, { signal } = {}) {
        log.push({ name, input, from });
        // What parts.md gives `from`, and nothing else.
        const odd = Object.keys(from).filter((k) => !['by', 'name', 'mayAnswer', 'onStop'].includes(k));
        if (odd.length) throw new Error(`from has no ${odd}`);
        return perform(name, input, signal);
      },
    },
    desktop: {
      screens: {},
      layout: () => ({ chosen: 'automatic', now: innerWidth < 600 ? 'phone' : 'desktop' }),
      screen(name, spec) { this.screens[name] = spec; },
      title: (id) => ({ w1: 'Hello', w2: 'Terminal', w3: 'Settings' })[id] ?? '',
    },
  };
}
