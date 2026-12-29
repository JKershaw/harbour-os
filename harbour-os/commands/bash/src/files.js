// The real files, in the shape the just-bash library asks for. Built from canon/packs/shell-commands.md (bash).
// The library's own ReadWriteFs hides links and dates that ls -l, find and stat need, so its commands get this instead.
import fs from 'node:fs';
import path from 'node:path';

const p = fs.promises;
const enc = (o) => (typeof o === 'string' ? o : o?.encoding) ?? 'utf8';
const kind = { ascii: 'latin1', binary: 'latin1', latin1: 'latin1', base64: 'base64', hex: 'hex' };
const bytes = (c, o) => (typeof c === 'string' ? Buffer.from(c, kind[enc(o)] ?? 'utf8') : c);
const shape = (s) => ({ isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink(), mode: s.mode & 0o7777, size: s.size, mtime: s.mtime, atime: s.atime, ctime: s.ctime, dev: s.dev, ino: s.ino, nlink: s.nlink, uid: s.uid, gid: s.gid, blocks: s.blocks, identity: `${s.dev}:${s.ino}` });

/** @param {() => Buffer} stdin what /dev/stdin holds */
export function realFiles(stdin) {
  const read = async (f) => (f === '/dev/stdin' ? stdin() : f === '/dev/null' ? Buffer.alloc(0) : p.readFile(f));
  return {
    readFile: async (f, o) => (await read(f)).toString(kind[enc(o)] ?? 'utf8'),
    readFileBytes: async (f) => (await read(f)).toString('latin1'),
    readFileBuffer: async (f) => new Uint8Array(await read(f)),
    writeFile: async (f, c, o) => { if (f !== '/dev/null') await p.writeFile(f, bytes(c, o)); },
    appendFile: async (f, c, o) => { if (f !== '/dev/null') await p.appendFile(f, bytes(c, o)); },
    exists: async (f) => fs.existsSync(f),
    stat: async (f) => shape(await p.stat(f)),
    lstat: async (f) => shape(await p.lstat(f)),
    mkdir: async (f, o) => { await p.mkdir(f, { recursive: !!o?.recursive }); },
    createExclusive: async (f, o) => { if (o.directory) await p.mkdir(f, { mode: o.mode }); else await (await p.open(f, 'wx', o.mode)).close(); },
    readdir: async (f) => (await p.readdir(f)).sort((a, b) => (a < b ? -1 : 1)),
    readdirWithFileTypes: async (f) => (await p.readdir(f, { withFileTypes: true })).map((e) => ({ name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory(), isSymbolicLink: e.isSymbolicLink() })).sort((a, b) => (a.name < b.name ? -1 : 1)),
    rm: async (f, o) => { const s = await p.lstat(f).catch((e) => { if (o?.force) return null; throw e; }); if (!s) return; if (s.isDirectory() && !o?.recursive) await p.rmdir(f); else await p.rm(f, { recursive: !!o?.recursive, force: !!o?.force }); },
    cp: async (a, b, o) => { if ((await p.stat(a)).isDirectory()) await p.cp(a, b, { recursive: !!o?.recursive, force: true, verbatimSymlinks: true }); else await p.copyFile(a, b); },
    mv: async (a, b) => { try { await p.rename(a, b); } catch (e) { if (e.code !== 'EXDEV') throw e; await p.cp(a, b, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true }); await p.rm(a, { recursive: true }); } },
    resolvePath: (base, f) => path.resolve(base, f),
    getAllPaths: () => [],
    chmod: (f, m) => p.chmod(f, m), symlink: (t, f) => p.symlink(t, f), link: (a, b) => p.link(a, b), readlink: (f) => p.readlink(f), realpath: (f) => p.realpath(f),
    utimes: (f, a, m) => p.utimes(f, a, m),
  };
}
