// Built from canon/harbour-os/settings.md. Writes and reads .zip files, piece by piece, with links and
// the "may be run" marks, and with more than 65,535 files or 4 GB (zip64).

const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const BIG = 0xffffffff;
const LINK = 0o120000;
const FILE = 0o100000;
const FOLDER = 0o040000;

/** Fields of `[bytes, value]`, little end first. */
function fields(...list) {
  const out = new Uint8Array(list.reduce((sum, [n]) => sum + n, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [n, value] of list) {
    if (n === 2) view.setUint16(at, value, true);
    else if (n === 4) view.setUint32(at, value, true);
    else view.setBigUint64(at, BigInt(value), true);
    at += n;
  }
  return out;
}

/** Puts bytes into a stream and reads what comes out. Many times quicker for small files than by way of a Blob. */
function through(bytes, stream) {
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {}); // what goes wrong is heard by whoever reads
  writer.close().catch(() => {});
  return stream.readable.getReader();
}
async function deflate(bytes) {
  const reader = through(bytes, new CompressionStream('deflate-raw'));
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

function dosTime(ms) {
  const d = new Date(ms);
  const year = d.getFullYear();
  if (!(year >= 1980 && year < 2108)) return [0, 33];
  return [d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, (year - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()];
}

/** Makes a .zip. `add` can be called without waiting for the one before. */
export function createZip() {
  const parts = [];
  let fresh = [];
  let freshSize = 0;
  const central = [];
  let count = 0;
  let at = 0;
  const put = (bytes) => {
    fresh.push(bytes); at += bytes.length; freshSize += bytes.length;
    if (freshSize > 16e6) { parts.push(new Blob(fresh)); fresh = []; freshSize = 0; }
  };
  return {
    /** @param {{ name: string, bytes?: Uint8Array, link?: string, folder?: boolean, run?: boolean, time?: number }} file */
    async add({ name, bytes = new Uint8Array(), link, folder, run, time = Date.now() }) {
      const label = new TextEncoder().encode(folder ? `${name}/` : name);
      const raw = link === undefined ? bytes : new TextEncoder().encode(link);
      const small = raw.length > 32 ? await deflate(raw) : raw;
      const packed = small.length < raw.length;
      const data = packed ? small : raw;
      const mode = link !== undefined ? LINK | 0o777 : folder ? FOLDER | 0o755 : FILE | (run ? 0o755 : 0o644);
      const start = at;
      const same = [[2, 0x0800], [2, packed ? 8 : 0], ...dosTime(time).map((n) => [2, n]), [4, crc32(raw)], [4, data.length], [4, raw.length], [2, label.length]];
      put(fields([4, 0x04034b50], [2, 20], ...same, [2, 0]));
      put(label);
      if (data.length) put(data);
      const far = start >= BIG;
      central.push(fields([4, 0x02014b50], [2, 0x032d], [2, far ? 45 : 20], ...same, [2, far ? 12 : 0], [2, 0], [2, 0], [2, 0], [4, (mode << 16 | (folder ? 16 : 0)) >>> 0], [4, far ? BIG : start]), label);
      if (far) central.push(fields([2, 1], [2, 8], [8, start]));
      count++;
    },
    end() {
      const start = at;
      for (const bytes of central) put(bytes);
      const long = at - start;
      if (count > 0xfffe || start >= BIG || long >= BIG) {
        const here = at;
        put(fields([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, count], [8, count], [8, long], [8, start]));
        put(fields([4, 0x07064b50], [4, 0], [8, here], [4, 1]));
      }
      const n = Math.min(count, 0xffff);
      put(fields([4, 0x06054b50], [2, 0], [2, 0], [2, n], [2, n], [4, Math.min(long, BIG)], [4, Math.min(start, BIG)], [2, 0]));
      return new Blob([...parts, ...fresh], { type: 'application/zip' });
    },
  };
}

/**
 * Reads a .zip.
 * @returns {Promise<{ files: { name: string, folder: boolean, link: boolean, run: boolean, size: number }[], read: (file) => Promise<Uint8Array> }>}
 */
export async function openZip(blob) {
  const bad = (why) => new Error(`This isn't a .zip file that can be read: ${why}.`);
  const get = async (from, size) => {
    if (from < 0 || from + size > blob.size) throw bad('a part of it is missing');
    return new Uint8Array(await blob.slice(from, from + size).arrayBuffer());
  };
  const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const tailAt = Math.max(0, blob.size - 65557);
  const tail = await get(tailAt, blob.size - tailAt);
  const t = view(tail);
  let i = tail.length - 22;
  while (i >= 0 && t.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw bad('it has no list of its files');
  let count = t.getUint16(i + 10, true);
  let long = t.getUint32(i + 12, true);
  let start = t.getUint32(i + 16, true);
  if (i >= 20 && t.getUint32(i - 20, true) === 0x07064b50) {
    const end = view(await get(Number(t.getBigUint64(i - 12, true)), 56));
    count = Number(end.getBigUint64(32, true));
    long = Number(end.getBigUint64(40, true));
    start = Number(end.getBigUint64(48, true));
  }

  const list = await get(start, long);
  const l = view(list);
  const files = [];
  for (let at = 0; files.length < count;) {
    if (at + 46 > list.length || l.getUint32(at, true) !== 0x02014b50) throw bad('its list of files is damaged');
    const [n, extra, more] = [28, 30, 32].map((o) => l.getUint16(at + o, true));
    const mode = list[at + 5] === 3 ? l.getUint32(at + 38, true) >>> 16 : 0;
    const name = new TextDecoder().decode(list.subarray(at + 46, at + 46 + n));
    const file = { name: name.replace(/\/$/, ''), folder: name.endsWith('/'), link: (mode & 0o170000) === LINK, run: !!(mode & 0o111),
      flags: l.getUint16(at + 8, true), method: l.getUint16(at + 10, true), crc: l.getUint32(at + 16, true),
      packed: l.getUint32(at + 20, true), size: l.getUint32(at + 24, true), start: l.getUint32(at + 42, true) };
    for (let e = at + 46 + n, end = e + extra; e + 4 <= end;) {
      const size = l.getUint16(e + 2, true);
      if (l.getUint16(e, true) === 1) {
        let o = e + 4;
        for (const key of ['size', 'packed', 'start']) if (file[key] === BIG && o + 8 <= end) { file[key] = Number(l.getBigUint64(o, true)); o += 8; }
      }
      e += 4 + size;
    }
    files.push(file);
    at += 46 + n + extra + more;
  }

  // Files stand one after another, so a stretch is read at once.
  let from = 0;
  let stretch = new Uint8Array();
  const near = async (at, size) => {
    if (at >= from && at + size <= from + stretch.length) return stretch.subarray(at - from, at - from + size);
    if (size > 4e6) return get(at, size);
    if (at < 0 || at + size > blob.size) throw bad('a part of it is missing');
    const got = await get(at, Math.min(8e6, blob.size - at));
    from = at; stretch = got;
    return got.subarray(0, size);
  };

  return {
    files,
    async read(file) {
      if (file.flags & 1) throw bad('it is locked with a password');
      const head = view(await near(file.start, 30));
      if (head.getUint32(0, true) !== 0x04034b50) throw bad(`"${file.name}" is damaged`);
      const data = await near(file.start + 30 + head.getUint16(26, true) + head.getUint16(28, true), file.packed);
      let bytes;
      if (file.method === 0) bytes = data.slice();
      else if (file.method === 8) bytes = await inflate(data, file.size).catch(() => { throw bad(`"${file.name}" is damaged`); });
      else throw bad(`"${file.name}" is packed in a way this can't read`);
      if (bytes.length !== file.size || crc32(bytes) !== file.crc) throw bad(`"${file.name}" is damaged`);
      return bytes;
    },
  };
}

/** Unpacks, and gives up as soon as there is more than was promised. */
async function inflate(data, size) {
  const out = new Uint8Array(size);
  let at = 0;
  const reader = through(data, new DecompressionStream('deflate-raw'));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { reader.cancel().catch(() => {}); throw new Error('too long'); }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new Error('too short');
  return out;
}
