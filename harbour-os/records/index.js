// Built from canon/harbour-os/things.md, things/records.md and canon/parts.md, "records".
//
// The one home of every record of the open workspace. They are held in memory: Files saves them with `snapshot()`
// and puts them back with `load()`.
//
// Kept in the browser: `localStorage['harbour-os-3-records']`, a whole number as text: the highest number that was
// ever put into an id. Nothing else.

import { TYPES, NEWEST, lineText, repeated } from './activity.js';
import { frozen, loose, same } from './copy.js';
import { counter } from './ids.js';

const KINDS = ['apps', 'programs', 'windows', 'questions', 'activity'];
const LETTER = { apps: 'a', programs: 'p', windows: 'w', questions: 'q', activity: 'n' };
const ALIVE = ['waiting', 'starting', 'running', 'stopping'];

const fail = (code, message) => Object.assign(new Error(message), { code });

function browserStorage() {
  try { return globalThis.localStorage; } catch { return undefined; } // reading the name itself can be refused
}

export function create(os = {}) {
  const tables = Object.fromEntries(KINDS.map((kind) => [kind, new Map()]));
  const values = new Map();
  const listeners = new Set();
  const ids = counter(browserStorage());

  const table = (kind) => {
    if (!KINDS.includes(kind)) throw fail('bad_input', `There are no records of the kind "${kind}".`);
    return tables[kind];
  };
  const current = (kind, id) => (kind === 'values' ? values.get(id) : tables[kind].get(id));

  function tell(kind, id) {
    const record = current(kind, id);
    const news = Object.freeze({ kind, id, record: record === undefined ? null : record });
    for (const listener of [...listeners]) {
      // A listener may change the same record again, and everybody has then been told the newer state already.
      // Passing on the older one afterwards would leave them believing it.
      if (current(kind, id) !== record) return;
      if (!listeners.has(listener)) continue;
      try { listener.fn(news); } catch (error) { console.error(error); } // the others still have to hear it
    }
  }

  // An id that was chosen elsewhere must not be given out again by us.
  const claim = (kind, id) => {
    if (id.startsWith(LETTER[kind])) ids.past(/^\d+$/.exec(id.slice(1))?.[0]);
  };

  function add(kind, fields = {}) {
    const records = table(kind);
    const id = fields.id ?? `${LETTER[kind]}${ids.next()}`;
    if (typeof id !== 'string' || !id) throw fail('bad_input', 'An id has to be a text.');
    if (records.has(id)) throw fail('failed', `There is already a record "${id}" in ${kind}.`);
    claim(kind, id);
    const record = frozen({ ...fields, id });
    records.set(id, record);
    tell(kind, id);
    return record;
  }

  function change(kind, id, fields = {}) {
    const records = table(kind);
    const old = records.get(id);
    if (!old) throw fail('not_found', `There is no record "${id}" in ${kind}.`);
    if (Object.hasOwn(fields, 'id') && fields.id !== id) throw fail('bad_input', 'The id of a record never changes.');
    const record = frozen({ ...old, ...fields });
    if (same(old, record)) return old;
    records.set(id, record);
    tell(kind, id);
    return record;
  }

  function remove(kind, id) {
    if (table(kind).delete(id)) tell(kind, id);
  }

  function setValue(name, value) {
    const old = values.get(name);
    const next = frozen(value);
    if (same(old, next)) return;
    if (next === undefined) values.delete(name);
    else values.set(name, next);
    tell('values', name);
  }

  function log({ type, text, from, app, program, site } = {}) {
    if (!TYPES.includes(type)) throw fail('bad_input', `A line of Activity is one of: ${TYPES.join(', ')}.`);
    const lines = tables.activity;
    const line = { type, text: lineText(text, (all) => os.permissions?.hide(all) ?? all), at: Date.now(), times: 1, from, app, program, site };
    const old = repeated([...lines.values()], line);
    const id = old?.id ?? `${LETTER.activity}${ids.next()}`;
    const record = frozen({ ...line, id, times: (old?.times ?? 0) + 1 });
    lines.delete(id); // a line that came again moves to the newest end
    lines.set(id, record);
    const dropped = [...lines.keys()].slice(0, Math.max(0, lines.size - NEWEST));
    dropped.forEach((oldest) => lines.delete(oldest));
    tell('activity', id);
    dropped.forEach((oldest) => tell('activity', oldest));
    return record;
  }

  /** What Files saves. It is a copy, to do with as they like. */
  function snapshot() {
    const windows = [...tables.windows.values()]
      .filter(({ shows }) => shows?.port === undefined && (shows?.program === undefined || tables.programs.has(shows.program)));
    const shown = new Set(windows.map(({ shows }) => shows?.program));
    const programs = [...tables.programs.values()].filter(({ id }) => shown.has(id));
    return loose({
      apps: [...tables.apps.values()],
      programs: programs.map(atRest),
      windows: windows.map(({ loaded, errors, ...kept }) => kept),
      activity: [...tables.activity.values()],
      values: Object.fromEntries(values),
      last: ids.last,
    });
  }

  /** Puts a snapshot in the place of everything there is. Listeners hear of each difference, when all of it is in. */
  function load(snapshot) {
    const list = (kind) => (Array.isArray(snapshot?.[kind]) ? snapshot[kind] : [])
      .filter((record) => typeof record?.id === 'string' && record.id);
    const next = {
      apps: list('apps'),
      // The file may come from somewhere else, so nothing in it is taken to be alive or to have a page.
      programs: list('programs').map(back),
      windows: list('windows').filter(({ shows }) => shows?.port === undefined)
        .map((window) => ({ ...window, loaded: false, errors: [] })),
      questions: [],
      activity: list('activity').slice(-NEWEST),
    };
    const changed = [];
    const put = (kind, records, entries) => {
      const before = new Map(records);
      records.clear();
      for (const [id, value] of entries) records.set(id, same(before.get(id), value) ? before.get(id) : frozen(value));
      for (const id of new Set([...before.keys(), ...records.keys()])) {
        if (before.get(id) !== records.get(id)) changed.push([kind, id]);
      }
    };
    ids.past(snapshot?.last);
    for (const kind of KINDS) {
      next[kind].forEach(({ id }) => claim(kind, id));
      put(kind, tables[kind], next[kind].map((record) => [record.id, record]));
    }
    put('values', values, Object.entries(snapshot?.values ?? {}).filter(([, value]) => value !== undefined));
    // Windows go before the programs they show, and come after them.
    const gone = ([kind, id]) => current(kind, id) === undefined;
    const order = (change) => (gone(change) ? -KINDS.indexOf(change[0]) - 10 : KINDS.indexOf(change[0]));
    changed.map((change) => [order(change), change]).sort((a, b) => a[0] - b[0])
      .forEach(([, [kind, id]]) => tell(kind, id));
  }

  return {
    all: (kind) => [...table(kind).values()],
    get: (kind, id) => table(kind).get(id),
    add,
    change,
    remove,
    on(fn) {
      const listener = { fn };
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    value: (name) => values.get(name),
    setValue,
    log,
    snapshot,
    load,
  };
}

/**
 * A program as it is saved: without its pages, and `stopped` if it was alive. A crash stays a crash.
 * One that was alive ends because Harbour OS is closed, so somebody asked for it. When it entered that state isn't
 * known yet: `load` says so.
 */
function atRest({ pages, ...program }) {
  if (!ALIVE.includes(program.state)) return program;
  const { exit, why, since, ...rest } = program;
  return { ...rest, state: 'stopped', asked: true };
}

/** A program as it comes back: without pages, and one that was still alive entered `stopped` just now. */
function back(program) {
  const rest = { ...atRest(program), pages: [] };
  return rest.state === 'stopped' && rest.since === undefined ? { ...rest, since: Date.now() } : rest;
}
