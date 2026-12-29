// Work that was saved while WebContainers were the runtime. What their `export` gives in the format `binary` is MessagePack, though it
// is written down nowhere: { d: { NAME: … } } is a folder, { f: { c: contents, m: marks, b: true } } a file, and { f: { s, m, l } } a link
// to `l`. Contents are text, and with `b` each byte is a character of its own. Seen with 1.6.1 on 24 December 2026
// (test/saved-with-webcontainers.bin). Here it becomes pieces as Node in a tab saves them (its src/save.js), which then brings them back.
const text = new TextDecoder(), MAGIC = 0x5441494e, FULL = 1 << 20, PART = 16 << 20;

/** Only as much of MessagePack as that uses. A text comes as its bytes, and names are read by `name` */
function reader(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let at = 0;
  const bytes = (n) => { if (at + n > b.length) throw new Error('cut off'); at += n; return b.subarray(at - n, at); };
  const map = (n) => { const m = new Map(); for (let i = 0; i < n; i += 1) { const key = next(); m.set(text.decode(key), next()); } return m; };
  function next() {
    const c = v.getUint8(at); at += 1;
    if (c < 0x80) return c;
    if (c < 0x90) return map(c & 15);
    if (c >= 0xa0 && c < 0xc0) return bytes(c & 31);
    const sized = { 0xc4: 1, 0xc5: 2, 0xc6: 4, 0xd9: 1, 0xda: 2, 0xdb: 4, 0xde: 2, 0xdf: 4, 0xcc: 1, 0xcd: 2, 0xce: 4 }[c];
    if (sized) { const n = sized === 1 ? v.getUint8(at) : sized === 2 ? v.getUint16(at) : v.getUint32(at); at += sized; return c === 0xde || c === 0xdf ? map(n) : c >= 0xcc && c <= 0xce ? n : bytes(n); }
    if (c === 0xc0) return null;
    if (c === 0xc2 || c === 0xc3) return c === 0xc3;
    throw new Error('something else');
  }
  const all = next();
  if (at !== b.length || !(all instanceof Map) || !(all.get('d') instanceof Map)) throw new Error('something else');
  return all;
}

/**
 * What is in it, as `{ found: [[folder, tree], …], run: [path], patch }`. There are three forms of it: one tree alone, several behind a
 * list `[[folder, size], …]` with its length in front, and what Harbour OS kept until the switch: several, then an index as JSON, then 8
 * digits in base 36 for the length of that, and "HARBOUR3". There, `run` names what may be run, and the last tree may be a patch
 * `{ gone, put }`: it goes over the others, after everything it names has been taken away.
 */
async function trees(blob) {
  const read = async (from, to) => reader(new Uint8Array(await blob.slice(from, to).arrayBuffer()));
  const tail = await blob.slice(-16).text();
  if (/^[0-9a-z]{8}HARBOUR3$/.test(tail)) {
    const end = blob.size - 16, start = end - parseInt(tail.slice(0, 8), 36), all = { found: [], run: [], patch: null }; let at = 0;
    for (const { path, size, run, patch } of JSON.parse(await blob.slice(start, end).text()).pieces) {
      const tree = await read(at, at += size), taken = patch && [...patch.gone, ...patch.put];
      if (taken) { all.run = all.run.filter((one) => !taken.some((name) => one === name || one.startsWith(`${name}/`))); all.patch = { taken, tree }; } else all.found.push([path, tree]);
      all.run.push(...run ?? []);
    }
    if (at !== start) throw new Error('cut off');
    return all;
  }
  const [, size, room] = /^(\d+)( *)\[\[/.exec(await blob.slice(0, 64).text()) ?? [];
  if (!size) return { found: [['.', await read(0, blob.size)]], run: [], patch: null };
  let at = size.length + room.length; const list = JSON.parse(await blob.slice(at, at + Number(size)).text()), found = []; at += Number(size);
  for (const [folder, length] of list) found.push([folder, await read(at, at += length)]);
  return { found, run: [], patch: null };
}

/** One tree of them all, with the patch over it and the marks set */
function merged({ found, run, patch }) {
  const home = new Map(), names = (path) => path.split('/').filter((name) => name && name !== '.');
  const lay = (at, tree) => { for (const [name, one] of tree) { const old = at.get(name)?.get('d'); if (old && one.has('d')) lay(old, one.get('d')); else at.set(name, one); } };
  const inside = (path, make) => { let at = home; for (const name of path) { if (make && !at.get(name)?.has('d')) at.set(name, new Map([['d', new Map()]])); at = at?.get(name)?.get('d'); } return at; };
  for (const [path, tree] of found) lay(inside(names(path), true), tree.get('d'));
  for (const path of patch?.taken ?? []) { const at = names(path), last = at.pop(); inside(at)?.delete(last); }
  if (patch) lay(home, patch.tree.get('d'));
  for (const path of run) { const at = names(path), last = at.pop(), file = inside(at)?.get(last)?.get('f'); if (file) file.set('m', (file.get('m') ?? 0o100664) | 0o111); }
  return home;
}

/** Pieces as Node in a tab makes them, or `null` if this wasn't saved with WebContainers either */
export async function fromWebContainers(blob) {
  let all; try { all = await trees(blob); } catch { return null; }
  const now = Date.now(), folders = [], pieces = []; let id = 0, files = [], parts = [], size = 0;
  const piece = (json, contents) => { const j = new TextEncoder().encode(JSON.stringify(json)), h = new DataView(new ArrayBuffer(16)); h.setUint32(0, MAGIC, true); h.setUint32(4, j.length, true); h.setFloat64(8, contents.reduce((n, c) => n + c.length, 0), true); pieces.push(new Blob([h, j, ...contents])); };
  const full = () => { if (files.length) piece({ files }, parts); files = []; parts = []; size = 0; };
  const folder = () => { id += 1; const made = { id, inside: new Map() }; folders.push(made); return made; };
  const into = (at, tree) => {
    for (const [name, one] of tree) {
      if (one.has('d')) { const next = folder(); at.inside.set(name, { folder: next }); into(next, one.get('d')); continue; }
      const f = one.get('f'); if (f.has('l')) { at.inside.set(name, { link: text.decode(f.get('l')) }); continue; }
      let c = f.get('c') ?? new Uint8Array(0); if (f.get('b')) c = Uint8Array.from(text.decode(c), (x) => x.charCodeAt(0));
      id += 1; at.inside.set(name, { file: id, mode: f.get('m') ?? 0o100664 });
      if (c.length > PART) for (let from = 0; from < c.length; from += PART) { const some = c.subarray(from, from + PART); piece({ files: [[id, some.length, from]] }, [some]); }
      else { files.push([id, c.length]); parts.push(c); size += c.length; if (size >= FULL) full(); }
    }
  };
  const home = folder();
  into(home, merged(all));
  full();
  piece({ folders: folders.map((f) => [f.id, 0o40755, now, [...f.inside].map(([name, x]) => (x.folder ? [name, x.folder.id] : x.link !== undefined ? [name, x.link, now] : [name, x.file, x.mode, now]))]) }, []);
  return pieces;
}
