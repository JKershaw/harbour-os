// Built from canon/harbour-os/files.md. Cuts a save into pieces, so that only what is new is written.
//
// The runtime gives the home folder as one Blob, in which the parts that didn't change are the ones
// from last time. A Blob doesn't say what it was made of, so `watchBlobs` remembers that for each one
// as it is made. A part seen before isn't even read again. Without that it still works: every byte is
// read, and only pieces with new content are written.
//
// Where a piece ends depends on the bytes just before that point and not on its place, so a byte added
// at the front moves everything and still changes only one piece.

const LEAST = 1 << 20;
const MOST = 4 << 20;
const WINDOW = 16 << 20;

const GEAR = new Uint32Array(256);
for (let i = 0, x = 0x9e3779b9; i < 256; i++) {
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  GEAR[i] = x;
}

/** Where the piece that starts at `from` ends, or 0 if more bytes are needed to tell. */
export function cut(bytes, from, isLast) {
  const left = bytes.length - from;
  if (left < MOST && !isLast) return 0;
  if (left <= LEAST) return bytes.length;
  const end = Math.min(bytes.length, from + MOST);
  let h = 0;
  for (let i = from + LEAST - 32; i < end; i++) {
    h = ((h << 1) + GEAR[bytes[i]]) | 0;
    if (h >>> 12 === 0 && i >= from + LEAST) return i + 1;
  }
  return end;
}

const madeOf = new WeakMap();

/** From now on, remembers what each Blob was made of. */
export function watchBlobs(scope = globalThis) {
  const Plain = scope.Blob;
  if (Plain.watched) return;
  scope.Blob = new Proxy(Plain, {
    construct(target, args, self) {
      const parts = args[0] && typeof args[0] === 'object' ? [...args[0]] : null;
      const blob = Reflect.construct(target, parts ? [parts, ...args.slice(1)] : args, self);
      if (parts?.some((part) => part instanceof Plain)) madeOf.set(blob, outline(blob, parts, Plain));
      return blob;
    },
    get: (target, name) => (name === 'watched' ? true : Reflect.get(target, name)),
  });
}

function outline(blob, parts, Plain) {
  let at = 0;
  const found = [];
  for (const part of parts) {
    const size = part instanceof Plain ? part.size : part?.byteLength ?? new TextEncoder().encode(String(part)).length;
    found.push(part instanceof Plain ? part : blob.slice(at, at + size));
    at += size;
  }
  return at === blob.size ? found : [blob.slice()];
}

/** The Blobs that one was made of, all the way down. Small neighbours are taken together. */
export function leaves(blob) {
  const flat = [];
  const walk = (one) => {
    const parts = madeOf.get(one);
    if (parts) parts.forEach(walk);
    else if (one.size) flat.push(one);
  };
  walk(blob);
  const found = [];
  let at = 0;
  let small = null;
  const end = () => { if (small !== null && at > small) found.push(blob.slice(small, at)); small = null; };
  for (const leaf of flat) {
    if (leaf.size < LEAST) small ??= at;
    else { end(); found.push(leaf); }
    at += leaf.size;
  }
  end();
  return found;
}

const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
export const hash = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));

const known = new WeakMap();

async function cutLeaf(leaf, read) {
  const pieces = [];
  for (let at = 0; at < leaf.size;) {
    const bytes = new Uint8Array(await leaf.slice(at, at + WINDOW).arrayBuffer());
    if (!bytes.length) throw new Error('The saved files could not be read');
    const isLast = at + bytes.length >= leaf.size;
    const work = [];
    let from = 0;
    while (from < bytes.length) {
      const to = cut(bytes, from, isLast);
      if (!to) break;
      const start = at + from;
      const end = at + to;
      work.push(hash(bytes.subarray(from, to)).then((key) => ({ key, size: end - start, start, end })));
      from = to;
    }
    pieces.push(...await Promise.all(work));
    at += from;
    read?.(from);
  }
  return pieces;
}

/** Whether it was cut before, so that cutting it again takes no time. */
export const seen = (lump) => leaves(lump).every((leaf) => known.has(leaf));

/**
 * @param {Blob} lump
 * @param {(bytes: number) => void} [read] Told how many more bytes have been dealt with.
 * @returns {Promise<{ key: string, size: number, blob: () => Blob }[]>} In order. Together they are the lump.
 */
export async function pieces(lump, read) {
  const list = leaves(lump);
  const found = new Array(list.length);
  let next = 0;
  const work = async () => {
    while (next < list.length) {
      const i = next++;
      const leaf = list[i];
      let own = known.get(leaf);
      if (!own) known.set(leaf, own = await cutLeaf(leaf, read));
      else read?.(leaf.size);
      found[i] = own.map(({ key, size, start, end }) => ({ key, size, blob: () => leaf.slice(start, end) }));
    }
  };
  await Promise.all([work(), work(), work()]);
  return found.flat();
}
