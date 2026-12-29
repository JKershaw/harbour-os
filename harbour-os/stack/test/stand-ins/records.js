// Stand-in for Records: only the windows. `load` is what Files does with a saved workspace.
export function create() {
  let windows = [];
  const listeners = new Set();
  const tell = (id, record) => listeners.forEach((fn) => fn({ kind: 'windows', id, record }));
  const keep = () => localStorage.setItem('stand-in-windows', JSON.stringify(windows));
  return {
    all: (kind) => (kind === 'windows' ? windows.map((one) => Object.freeze({ ...one })) : []),
    get: (kind, id) => (kind === 'windows' ? windows.find((one) => one.id === id) : undefined),
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    add(kind, fields) { windows.push(fields); keep(); tell(fields.id, fields); return fields; },
    change(kind, id, fields) { const one = windows.find((w) => w.id === id); Object.assign(one, fields); keep(); tell(id, one); },
    remove(kind, id) { windows = windows.filter((w) => w.id !== id); keep(); tell(id, null); },
    load() {
      const saved = JSON.parse(localStorage.getItem('stand-in-windows') ?? '[]');
      for (const one of saved) { windows.push(one); tell(one.id, one); }
    },
  };
}
