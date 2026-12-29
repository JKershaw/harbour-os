// Stand-in for Files: whether the workspace is taken.
export function create() {
  let blocked = null;
  const listeners = new Set();
  return {
    state: () => ({ blocked }),
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    block(why) { blocked = { why, choices: [] }; listeners.forEach((fn) => fn({ blocked })); },
  };
}
