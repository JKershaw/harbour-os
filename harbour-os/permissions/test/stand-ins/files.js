// The runtime's `files`, in memory, for tests in plain Node. Not part of the build.
export function memoryFiles() {
  const files = new Map();
  const watchers = new Set();
  const changed = () => watchers.forEach((fn) => fn());
  return {
    files: {
      makeFolder: async () => {},
      list: async (path) => [...files.keys()].filter((name) => name.startsWith(`${path}/`)).map((name) => ({ name: name.slice(path.length + 1), folder: false })),
      read: async (path) => files.get(path) ?? Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' })),
      write: async (path, data) => { files.set(path, new TextEncoder().encode(data)); changed(); },
      remove: async (path) => { files.delete(path); changed(); },
      watch: (path, fn) => { watchers.add(fn); return () => watchers.delete(fn); },
    },
    watchers,
  };
}
