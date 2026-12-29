// Stand-in: the records, in memory.
export function create() {
  const kinds = new Map(), values = new Map(), fns = new Set();
  let n = 0;
  const of = (k) => kinds.get(k) ?? kinds.set(k, new Map()).get(k);
  const tell = (kind, id, record) => fns.forEach((fn) => fn({ kind, id, record }));
  return {
    all: (k) => [...of(k).values()],
    get: (k, id) => of(k).get(id),
    add(k, f) { const id = f.id ?? `${k}-${Date.now().toString(36)}-${++n}`; const r = Object.freeze({ ...f, id }); of(k).set(id, r); tell(k, id, r); return r; },
    change(k, id, f) { const r = Object.freeze({ ...of(k).get(id), ...f }); of(k).set(id, r); tell(k, id, r); return r; },
    remove(k, id) { of(k).delete(id); tell(k, id, null); },
    on: (fn) => (fns.add(fn), () => fns.delete(fn)),
    value: (name) => values.get(name),
    setValue(name, v) { values.set(name, v); tell('values', name, v); },
    log() {},
  };
}
