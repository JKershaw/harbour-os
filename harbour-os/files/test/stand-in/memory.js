// A stand-in for Runtime, for trying Files: it does what canon/harbour-os/runtime.md says, in memory.
// `run` knows only `node FILE ARGS`, with as much of `node:fs` as inside.js uses.

const fail = (code, path) => Object.assign(new Error(`${code}: ${path}`), { code });

export function createMemory() {
  let nodes = null; // path → { bytes, run } or { folder: true } or { link }
  const watchers = new Set();
  const kept = new Map(); // top folder → { text, blob }, so that what didn't change is the same Blob
  const HOME = '/home/me';
  const alive = () => { if (!nodes) throw new Error('The runtime isn\'t running'); };
  const parent = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
  const changed = (path) => { for (const [where, fn] of watchers) if (path === where || path.startsWith(`${where}/`) || where.startsWith(`${path}/`)) queueMicrotask(fn); };
  const follow = (path, n = 0) => { // links on the way count too
    const parts = path.split('/').slice(1);
    for (let i = 1; i <= parts.length; i++) {
      const here = `/${parts.slice(0, i).join('/')}`;
      const node = nodes.get(here);
      if (node?.link !== undefined && n < 9) return follow([new URL(node.link, `file://${here}`).pathname, ...parts.slice(i)].join('/'), n + 1);
    }
    return path;
  };
  const folders = (path) => { if (path === '/' || nodes.get(path)?.folder) return; if (nodes.has(path)) throw fail('ENOTDIR', path); folders(parent(path)); nodes.set(path, { folder: true }); };
  const under = (path) => [...nodes.keys()].filter((one) => one.startsWith(`${path}/`));
  const names = (path) => {
    const at = follow(path);
    if (!nodes.has(at)) throw fail('ENOENT', path);
    if (!nodes.get(at).folder) throw fail('ENOTDIR', path);
    return under(at).filter((one) => !one.slice(at.length + 1).includes('/')).map((one) => one.slice(at.length + 1));
  };
  const now = {
    read(path) { const node = nodes.get(follow(path)); if (!node) throw fail('ENOENT', path); if (node.folder) throw fail('EISDIR', path); return node.bytes.slice(); },
    write(path, data) { const at = follow(path); if (nodes.get(at)?.folder) throw fail('EISDIR', path); folders(parent(at)); nodes.set(at, { ...nodes.get(at), time: Date.now(), bytes: typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data) }); changed(at); },
    list: (path) => names(path).map((name) => ({ name, folder: !!nodes.get(`${follow(path)}/${name}`).folder })),
    makeFolder(path) { folders(path); changed(path); },
    rename(from, to) {
      if (!nodes.has(from)) throw fail('ENOENT', from);
      folders(parent(to));
      for (const one of [from, ...under(from)]) { nodes.set(to + one.slice(from.length), nodes.get(one)); nodes.delete(one); }
      changed(from); changed(to);
    },
    remove(path) { if (!nodes.has(path)) throw fail('ENOENT', path); for (const one of [path, ...under(path)]) nodes.delete(one); changed(path); },
  };
  const later = (fn) => async (...args) => { await null; alive(); return fn(...args); };

  function pretendNode(args) {
    const fs = {
      readdirSync: (path) => names(path),
      lstatSync(path) { const n = nodes.get(path); if (!n) throw fail('ENOENT', path); return { mtimeMs: n.time ?? 1.7e12, ctimeMs: n.time ?? 1.7e12, size: n.bytes?.length ?? 0, mode: n.run ? 0o755 : 0o644, isSymbolicLink: () => n.link !== undefined, isDirectory: () => !!n.folder, isFile: () => !!n.bytes }; },
      readlinkSync: (path) => nodes.get(path).link,
      writeFileSync: (path, text) => now.write(path, text),
      readFileSync: (path) => new TextDecoder().decode(now.read(path)),
      chmodSync(path) { nodes.get(path).run = true; },
      mkdirSync: (path) => folders(path),
      symlinkSync(to, path) { if (nodes.has(path)) throw fail('EEXIST', path); nodes.set(path, { link: to }); changed(path); },
    };
    new Function('require', 'process', new TextDecoder().decode(now.read(args[0])))(() => fs, { argv: ['node', ...args], env: { HOME } });
  }

  const memory = {
    slow: 0, broken: null, nodes: () => nodes,
    async start() { await new Promise((done) => setTimeout(done, 20)); nodes = new Map([['/home', { folder: true }], [HOME, { folder: true }], ['/tmp', { folder: true }]]); },
    async run({ command, args, folder }) {
      alive();
      let code = 0; let said = '';
      // `memory.npm(folder, args)` says what npm does, and `memory.other(command, args, folder)` any other command.
      // Either may give a promise, which goes on until it is kept or the program is made to stop.
      const does = command === 'npm'
        ? ((memory.ran ??= []).push([folder, args[0]]), memory.npm?.(folder, args, now) ?? { code: 1, said: 'npm error network' })
        : memory.other?.(command, args, folder, now);
      if (does !== undefined) {
        const hear = [];
        let end;
        const ended = new Promise((done) => { end = done; });
        Promise.resolve(does).then((result) => { if (result.said) hear.forEach((fn) => fn(result.said)); end({ code: result.code }); });
        return { onOutput(fn) { hear.push(fn); return () => {}; }, write() {}, resize() {}, ask() {}, force() { (memory.forced ??= []).push(command); end({ code: 137 }); }, ended };
      }
      try { if (command !== 'node') code = 127; else pretendNode(args); } catch (error) { code = 1; said = String(error.stack); }
      return { onOutput(fn) { if (said) fn(said); return () => {}; }, write() {}, resize() {}, ask() {}, force() {}, ended: Promise.resolve({ code }) };
    },
    onPort: () => () => {}, onLink: () => () => {}, onPageError: () => () => {}, addToPages: () => () => {},
    files: { ...Object.fromEntries(Object.entries(now).map(([name, fn]) => [name, later(fn)])), watch(path, fn) { const one = [path, fn]; watchers.add(one); return () => watchers.delete(one); } },
    async save(how = {}) {
      alive();
      const unknown = Object.keys(how).filter((key) => key !== 'apart');
      if (unknown.length) throw new Error(`save() takes only \`apart\`, not ${unknown}`);
      const apart = how.apart ?? [];
      for (const folder of apart) if (!folder.startsWith(`${HOME}/`)) throw fail('EINVAL', folder);
      memory.saves = (memory.saves ?? 0) + 1;
      if (memory.slow) await new Promise((done) => setTimeout(done, memory.slow));
      if (memory.broken) throw memory.broken instanceof Error || memory.broken instanceof DOMException ? memory.broken : new Error(memory.broken);
      const inside = (path, folder) => path === folder || path.startsWith(`${folder}/`);
      const all = [...nodes].filter(([path]) => path.startsWith(`${HOME}/`) && !inside(path, `${HOME}/.harbour-os`));
      // What didn't change is the very same Blob as last time.
      const pack = (name, list) => {
        // A folder of packages is a Blob of its own, so that a change beside it leaves it alone.
        const groups = Map.groupBy(list, ([path]) => /^.*?\/(node_modules|_cacache)(?=\/|$)/.exec(path)?.[0] ?? path.split('/')[3]);
        const heads = []; const parts = [];
        for (const [top, some] of groups) {
          const key = `${name} ${top}`;
          const was = kept.get(key);
          const same = was && was.list.length === some.length && was.list.every(([path, node], i) => path === some[i][0] && node === some[i][1]);
          const blob = same ? was.blob : new Blob(some.map(([, node]) => node.bytes ?? new Uint8Array()));
          kept.set(key, { list: some, blob });
          heads.push(...some.map(([path, { bytes, ...node }]) => ({ path, ...node, size: bytes?.length })));
          parts.push(blob);
        }
        const head = new TextEncoder().encode(JSON.stringify(heads));
        return [new Blob([new Uint32Array([head.length]), head]), ...parts];
      };
      return {
        pieces: pack('', all.filter(([path]) => !apart.some((folder) => inside(path, folder)))),
        apart: apart.filter((folder) => nodes.has(folder)).map((folder) => ({ folder, pieces: pack(folder, all.filter(([path]) => inside(path, folder))) })),
      };
    },
    async restore(saved) {
      alive();
      // `{ pieces, apart }`, or the list that was saved before there was `apart`.
      const lists = saved?.pieces ? [saved.pieces, ...(saved.apart ?? []).map((one) => one.pieces)] : [[saved].flat()];
      for (const list of lists) {
        const bytes = new Uint8Array(await new Blob(list).arrayBuffer());
        const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
        let at = 4 + size;
        for (const { path, size: long, ...node } of JSON.parse(new TextDecoder().decode(bytes.subarray(4, at)))) {
          nodes.set(path, long === undefined ? node : { ...node, bytes: bytes.slice(at, at += long) });
        }
      }
      changed(HOME);
    },
    async stop() { nodes = null; },
  };
  return memory;
}
