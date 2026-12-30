// Where a command reads from and writes to. Built from canon/packs/shell-commands.md (bash) and canon/packs/webcontainers.md.
//
// Every stream has the same calls: read() gives bytes or null at the end, unread(bytes) puts some back, write(bytes)
// gives a promise only when the reader is behind, keep() and drop() count who still holds it.
import fs from 'node:fs';
import tty from 'node:tty';
import { encode } from './text.js';
import { inTab } from '../../lib/here.js';
import { interrupt, onHit, stopped } from './interrupt.js';

/**
 * In the runtime a child isn't given an open file, and is not always told that nobody reads it, so bash does both
 * itself. `HARBOUR_NO_FDS=1` does the same on any computer, for tests.
 */
export const copies = inTab || process.env.HARBOUR_NO_FDS === '1';

/** Thrown when nobody reads what is written any more. The command that wrote it ends quietly. */
export class PipeClosed extends Error { constructor() { super('Broken pipe'); this.code = 'EPIPE'; } }

/** A moment in which messages are heard and timers run. In a tab `setImmediate` may leave too little room for them. */
export const moment = () => new Promise((r) => { if (copies) setTimeout(r, 1); else setImmediate(r); });
/** What is held in this program: more takes the whole tab down, or all of a computer's memory. */
const MOST = 256 << 20;
export const holdable = (size) => { if (size > MOST) throw Object.assign(new Error('too much to hold in memory'), { code: 'ENOBUFS' }); };
/** `<( )` and `>( )` that are pipes and not files: name to this side's end. See Shell.substitute. */
export const piped = new Map();

/**
 * Files without an end. In a tab they are read with a rest after each piece: what is copied from them on to a
 * program is all taken at once, and piles up there until the tab goes down. There may also be no `/dev/zero` there.
 */
const ENDLESS = new Set(['/dev/urandom', '/dev/zero']);
const rest = () => new Promise((r) => setTimeout(r, 2));

class Stream {
  constructor() { this.holders = 1; this.back = null; this.loop = false; }
  keep() { this.holders++; return this; }
  drop() { if (--this.holders === 0) this.close(); }
  close() {}
  unread(b) { if (b?.length) this.back = this.back ? Buffer.concat([b, this.back]) : b; }
  /** Waits until there is something to read, or nothing more to come, and takes nothing. */
  async ready() {
    if (this.back) return;
    this.filling ??= this.more().then((b) => { this.filling = null; if (b) this.back = this.back ? Buffer.concat([this.back, b]) : b; }, (e) => { this.filling = null; throw e; });
    await this.filling;
  }
  async read() { if (!this.back) await this.ready(); const b = this.back; this.back = null; return b; }
  async more() { const e = new Error('Bad file descriptor'); e.code = 'EBADF'; throw e; }
  write() { const e = new Error('Bad file descriptor'); e.code = 'EBADF'; throw e; }
  /** A line without its end, or null. `whole` is false when the text ended without the delimiter. */
  async until(delimiter = 10) {
    const parts = []; let size = 0;
    for (;;) {
      const b = await this.read();
      if (!b) return parts.length ? { bytes: Buffer.concat(parts), whole: false } : null;
      const i = b.indexOf(delimiter);
      if (i < 0) { holdable(size += b.length); parts.push(b); continue; }
      if (i + 1 < b.length) this.unread(b.subarray(i + 1));
      parts.push(b.subarray(0, i));
      return { bytes: Buffer.concat(parts), whole: true };
    }
  }
  async all() { const parts = []; let size = 0; for (let b; (b = await this.read());) { holdable(size += b.length); parts.push(b); } return Buffer.concat(parts); }
  isTTY() { return false; }
}

const pauseCell = new Int32Array(new SharedArrayBuffer(4));
/** Writes everything, waiting when the other side is slow. */
export function writeAll(fd, b, at = null) {
  for (let o = 0; o < b.length;) {
    try { const n = fs.writeSync(fd, b, o, b.length - o, at === null ? null : at + o); o += n; } catch (e) {
      if (e.code === 'EAGAIN') { Atomics.wait(pauseCell, 0, 0, 5); continue; }
      if (e.code === 'EPIPE') throw new PipeClosed();
      throw e;
    }
  }
}

/** Those of our outputs that nobody reads any more. In a tab a write may not fail then, but an event comes later. */
const unread = new Set();
export function hearClosing() { if (copies) for (const [fd, s] of [[1, process.stdout], [2, process.stderr]]) s.on('error', () => { unread.add(fd); }); }

/** What this program was started with: 0, 1 or 2. */
export class Inherited extends Stream {
  constructor(n) { super(); this.fd = n; this.touched = false; this.waiting = null; }
  isTTY() { return tty.isatty(this.fd); }
  write(b) { if (unread.has(this.fd)) throw new PipeClosed(); writeAll(this.fd, b); }
  // Reads only when asked, so that a child started before anything was read gets the real thing
  async more() {
    this.touched = true;
    const s = process.stdin;
    if (!this.hooked) {
      this.hooked = true; this.over = false;
      const wake = this.wake = () => { const w = this.waiting; this.waiting = null; w?.(); };
      this.ended = () => { this.over = true; wake(); };
      s.on('readable', wake); for (const event of ['end', 'close', 'error']) s.on(event, this.ended);
    }
    s.ref?.();
    // The prompt's line reader has stopped the keyboard, and then nothing would keep bash alive while it waits.
    if (this.prompted) s.resume();
    for (;;) {
      // The keyboard. A program that is fed from it, and lives on after Ctrl+C, goes on being fed.
      if (interrupt.aborted) throw stopped();
      const b = s.read();
      if (b?.length) { s.unref?.(); return typeof b === 'string' ? Buffer.from(b) : b; }
      if (this.over || s.readableEnded || s.destroyed) return null;
      let off;
      await new Promise((r) => { this.waiting = r; off = onHit(() => { if (interrupt.aborted) r(); }); });
      off();
    }
  }
  /** Gives the keyboard back to the prompt, and the next child gets the real thing again. */
  release() {
    if (!this.hooked) return;
    process.stdin.removeListener('readable', this.wake);
    for (const event of ['end', 'close', 'error']) process.stdin.removeListener(event, this.ended);
    this.hooked = false; this.touched = false;
    process.stdin.ref?.();
  }
}

export class FileStream extends Stream {
  constructor(file, flags) {
    super();
    const through = piped.get(file); if (through) return through.keep();
    if (file === '/dev/zero' && !fs.existsSync(file)) return new Zero();
    if (flags[0] !== 'r' && fs.existsSync(file) && fs.statSync(file).isDirectory()) throw Object.assign(new Error('Is a directory'), { code: 'EISDIR' });
    this.fd = fs.openSync(file, flags, 0o666); this.file = file; this.flags = flags; this.at = 0; this.both = flags === 'r+' || flags === 'rw';
    this.device = !fs.fstatSync(this.fd).isFile(); this.endless = copies && ENDLESS.has(file);
  }
  isTTY() { return this.device && tty.isatty(this.fd); }
  async more() {
    if (this.endless) await rest();
    if (this.device && interrupt.aborted) throw stopped();
    const b = Buffer.allocUnsafe(65536); // /dev/urandom gives no more than this at a time there
    const n = this.device ? await new Promise((ok, no) => fs.read(this.fd, b, 0, b.length, null, (e, c) => (e ? no(e) : ok(c)))) : fs.readSync(this.fd, b, 0, b.length, this.at);
    this.at += n;
    return n ? b.subarray(0, n) : null;
  }
  write(b) { if (this.held !== undefined) holdable(this.held += b.length); if (this.both) { writeAll(this.fd, b, this.at); this.at += b.length; } else writeAll(this.fd, b); }
  close() { try { fs.closeSync(this.fd); } catch { /* already closed */ } }
}

/** /dev/null */
export class Nothing extends Stream { constructor() { super(); this.nothing = true; } async more() { return null; } write() {} }

/** /dev/zero, where there is none. */
class Zero extends Stream { async more() { await rest(); if (interrupt.aborted) throw stopped(); return Buffer.alloc(65536); } write() {} }

/** Text to read: a here-document, or `<<<`. */
export class Text extends Stream {
  constructor(b) { super(); this.back = b.length ? b : null; }
  async more() { return null; }
}

/** Keeps what is written, for $( ). */
export class Collector extends Stream {
  constructor() { super(); this.parts = []; this.size = 0; }
  write(b) { if (b.length) { holdable(this.size += b.length); this.parts.push(Buffer.from(b)); } }
  drop() { super.drop(); if (this.holders <= 1) this.free?.(); }
  /** Waits until no program that was left running can still write here. */
  alone() {
    if (this.holders <= 1) return undefined;
    return new Promise((r) => { const off = onHit(() => { if (interrupt.aborted) done(); }); const done = () => { off(); r(); }; this.free = done; });
  }
  bytes() { return this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts); }
}

const FULL = 65536;
/** A pipe between two commands that run here: gives [reader, writer]. */
export function pipe() {
  const s = { list: [], size: 0, ended: false, gone: false, reader: null, writers: [] };
  const wakeWriters = () => { const w = s.writers; s.writers = []; for (const f of w) f(); };
  const wakeReader = () => { const r = s.reader; s.reader = null; r?.(); };
  class Reader extends Stream {
    async more() {
      for (;;) {
        // All that is waiting, as one: a program that writes a line at a time would else cost a message for each, further on
        if (s.list.length) { const b = s.list.length === 1 ? s.list[0] : Buffer.concat(s.list); s.list = []; s.size = 0; wakeWriters(); return b; }
        // What stopped the writer stops the reader too, so that it doesn't answer for half of its input
        if (s.ended) { if (interrupt.aborted) throw stopped(); return null; }
        // A Ctrl+C ends the wait also when a job holds the other end, which it doesn't end
        const at = interrupt.hits; let off;
        await new Promise((r) => { s.reader = r; off = onHit(() => { if (interrupt.aborted) r(); }); });
        off();
        if (interrupt.aborted && interrupt.hits !== at) throw stopped();
      }
    }
    close() { s.gone = true; s.list = []; s.size = 0; wakeWriters(); }
  }
  class Writer extends Stream {
    write(b) {
      if (s.gone) throw new PipeClosed();
      if (!b.length) return undefined;
      s.list.push(Buffer.from(b)); s.size += b.length; wakeReader();
      if (s.size >= FULL) return new Promise((r) => { s.writers.push(r); });
      return undefined;
    }
    close() { s.ended = true; wakeReader(); }
  }
  return [new Reader(), new Writer()];
}

export const text = (s) => new Text(encode(s));
