// Stand-ins for the other parts, as canon/parts.md describes them, only as far as Permissions uses them.
// Works in Node and in a page. Not part of the build.
import { create } from '../../index.js';

export function memory() {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) };
}

export function records() {
  const kinds = {};
  const listeners = new Set();
  const lines = [];
  const values = new Map();
  const of = (kind) => (kinds[kind] ??= new Map());
  const tell = (kind, id) => listeners.forEach((fn) => fn({ kind, id, record: of(kind).get(id) ?? null }));
  return {
    lines,
    all: (kind) => [...of(kind).values()],
    get: (kind, id) => of(kind).get(id),
    add(kind, fields) {
      const record = Object.freeze({ id: fields.id ?? crypto.randomUUID(), ...fields });
      of(kind).set(record.id, record);
      tell(kind, record.id);
      return record;
    },
    change(kind, id, fields) {
      of(kind).set(id, Object.freeze({ ...of(kind).get(id), ...fields }));
      tell(kind, id);
    },
    remove(kind, id) {
      of(kind).delete(id);
      tell(kind, id);
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    value: (name) => values.get(name),
    setValue(name, value) {
      if (value === undefined) values.delete(name);
      else values.set(name, structuredClone(value));
      listeners.forEach((fn) => fn({ kind: 'values', id: name, record: value ?? null }));
    },
    log: (line) => lines.push(line),
  };
}

export function standIns({ runtime, storage = memory(), every, page = {} } = {}) {
  const handlers = {};
  const notices = [];
  const done = [];
  const os = {
    records: records(),
    controls: {
      handle: (name, fn) => { handlers[name] = fn; },
      async do(name, input, from = { by: 'script' }) {
        done.push({ name, input, from });
        if (!handlers[name]) return { ok: true };
        try {
          return { ok: true, ...(await handlers[name](input, from)) };
        } catch (error) {
          return { ok: false, code: error.code ?? 'failed', message: error.message };
        }
      },
    },
    desktop: { notice: (notice) => { notices.push(notice); return () => notices.splice(notices.indexOf(notice), 1); } },
    programs: { guard: (promise) => promise },
    files: { save: async () => { done.push('saved'); }, workspace: { id: 'one', name: 'My workspace' }, workspaces: { list: async () => [{ id: 'one' }, { id: 'two' }] } },
    runtime,
  };
  os.permissions = create(os, { storage, every, page });
  os.permissions.begin();
  return { os, notices, done, storage };
}
