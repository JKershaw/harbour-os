// grep. Built from canon/harbour-os/commands.md. It prints each line as soon as it has read it.
import fs from 'node:fs';
import path from 'node:path';
import { compile } from '../pattern.js';
import { FileStream, holdable } from '../streams.js';
import { problem } from '../shell.js';
import { decode, encode } from '../text.js';
import { options, Usage } from './options.js';
import { regex, posix, BadRegex } from './regex.js';

const LONG = { 'extended-regexp': 'E', 'fixed-strings': 'F', 'basic-regexp': 'G', 'perl-regexp': 'P', 'regexp=': 'e', 'file=': 'f', 'ignore-case': 'i', 'no-ignore-case': '1', 'invert-match': 'v', 'word-regexp': 'w', 'line-regexp': 'x', count: 'c', 'color=?': 'k', 'colour=?': 'k', 'files-with-matches': 'l', 'files-without-match': 'L', 'max-count=': 'm', 'only-matching': 'o', quiet: 'q', silent: 'q', 'no-messages': 's', 'byte-offset': 'b', 'with-filename': 'H', 'no-filename': 'h', 'line-number': 'n', recursive: 'r', 'dereference-recursive': 'R', 'after-context=': 'A', 'before-context=': 'B', 'context=': 'C', text: 'a', 'null-data': 'z', null: 'Z', 'include=': '+', 'exclude=': '~', 'exclude-dir=': '/', 'line-buffered': 'U', 'binary-files=': 'j', 'no-group-separator': '!', 'initial-tab': 'T', 'label=': 'J' };

export async function grep(sh, st, args, t) {
  const say = (s) => sh.say(st, `grep: ${s}\n`);
  let o; let rest;
  try { [o, rest] = options('grep', args, 'grep', 'efmABCdD', LONG); } catch (e) { if (!(e instanceof Usage)) throw e; sh.say(st, `grep: ${e.message.replace("\nTry 'grep", "\nUsage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep")}\n`); return 2; }
  if (t.name === 'egrep') o.E = true; if (t.name === 'fgrep') o.F = true;
  if (o.T) { say('-T is not supported'); return 2; }
  const given = o.list.filter(([c]) => c === 'e' || c === 'f'); let patterns = [];
  for (const [c, v] of given) { if (c === 'e') patterns.push(...v.split('\n')); else { try { const l = decode(v === '-' ? await st.fds.get(0).all() : fs.readFileSync(path.resolve(st.cwd, v))).split('\n'); if (l.at(-1) === '') l.pop(); patterns.push(...l); } catch (e) { say(`${v}: ${problem(e)}`); return 2; } } }
  if (!given.length) { if (!rest.length) { sh.say(st, "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n"); return 2; } patterns = rest.shift().split('\n'); }
  const kind = o.list.filter(([c]) => 'EFGP'.includes(c)).at(-1)?.[0] ?? (t.name === 'egrep' ? 'E' : t.name === 'fgrep' ? 'F' : 'G');
  // What only the program of the same name can do.
  if (kind === 'P' && t.file && patterns.some((p) => p.includes('\\K'))) return sh.program(st, { kind: 'program', name: t.name, file: t.file, shown: t.file }, [t.name, ...args]);
  let find;
  try {
    const one = (p) => { let s = kind === 'F' ? p.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&') : kind === 'P' ? regex(p, { perl: true }).source : posix(p, { ext: kind === 'E' }).source; const W = '[\\p{L}\\p{N}_]'; if (o.x) s = `^(?:${s})$`; else if (o.w) s = `(?<!${W})(?:${s})(?!${W})`; return s; };
    const list = patterns.map(one); const src = (kind === 'F' ? [...list].sort((a, b) => b.length - a.length) : list).map((s) => (list.length > 1 ? `(?:${s})` : s)).join('|');
    if (!patterns.length) find = () => null; else { let re; try { re = new RegExp(src, `gu${o.i || o.y ? 'i' : ''}`); } catch (e) { if (kind !== 'P') throw e; re = new RegExp(src.replaceAll('\\p{L}\\p{N}_', '\\w'), `g${o.i ? 'i' : ''}`); } find = (l, at = 0) => { re.lastIndex = at; return re.exec(l); }; }
  } catch (e) { say(e instanceof BadRegex ? e.message : 'Invalid regular expression'); return 2; }
  const n = (k) => (o[k] === undefined ? undefined : Number(o[k])); const context = n('C') ?? 0; const before = n('B') ?? context; const after = n('A') ?? context; const most = n('m') ?? Infinity;
  for (const k of ['A', 'B', 'C']) if (o[k] !== undefined && !/^\d+$/.test(o[k])) { say(`${o[k]}: invalid context length argument`); return 2; } if (Number.isNaN(most)) { say('invalid max count'); return 2; }
  const globs = (c) => o.list.filter(([k]) => k === c).map(([, v]) => compile(v.replace(/\/$/, ''), {})); const only = globs('+'); const not = globs('~'); const notDirs = globs('/');
  // With no file named, -r searches the folder it is in, and then names the files without `./`.
  const deep = o.r || o.R; const bare = deep && !rest.length; if (!rest.length) rest = [deep ? '.' : '-'];
  let named = o.h ? false : o.H || rest.length > 1 || deep; const hs = o.list.filter(([c]) => c === 'h' || c === 'H').at(-1); if (hs) named = hs[0] === 'H';
  const colour = o.k === 'always'; const c = (code, s) => (colour ? `\x1b[${code}m\x1b[K${s}\x1b[m\x1b[K` : s);
  let found = false; let wrong = false; const eol = o.z ? 0 : 10; const end = o.z ? '\0' : '\n'; let printed = false;
  const outFd = st.fds.get(1); let outStat = null; try { if (outFd?.file) outStat = fs.fstatSync(outFd.fd); } catch { /* not a file */ }

  const file = async (name, shown) => {
    let s; try { if (name === '-' || name === '/dev/stdin') s = st.fds.get(0)?.keep(); else { const f = path.resolve(st.cwd, name); if (fs.statSync(f).isDirectory()) { if (!o.s) say(`${shown}: Is a directory`); wrong = true; return; } s = new FileStream(f, 'r'); if (outStat && s.fd !== undefined && outStat.ino === fs.fstatSync(s.fd).ino && outFd.flags !== 'r') { s.drop(); say(`${shown}: input file is also the output`); wrong = true; return; } } } catch (e) { const why = problem(e); if (!o.s) say(`${shown}: ${why}`); wrong = true; return; }
    if (!s) return;
    if (name === '-') shown = o.J ?? '(standard input)';
    let count = 0; let line = 0; let offset = 0; const held = []; let left = 0; let lastShown = 0; let binary = null; let out = '';
    const put = (l, no, off, mark) => { out += `${named ? c(35, shown) + (o.Z ? '\0' : c(36, mark)) : ''}${o.n ? c(32, no) + c(36, mark) : ''}${o.b ? c(32, off) + c(36, mark) : ''}${l}${end}`; };
    const flush = async () => { if (out) { const b = encode(out); out = ''; const w = sh.print(st, b); if (w) await w; } };
    const quiet = o.q || o.c || o.l || o.L;
    try {
      let rem = null; let done = false; let long = []; let size = 0; // a line that hasn't ended yet, in pieces
      while (!done) {
        let b = await s.read();
        if (b && rem && b.indexOf(eol) < 0 && (binary === false || o.a || o.z)) { long.push(b); holdable(size += b.length); continue; }
        if (long.length) { rem = Buffer.concat([rem, ...long]); long = []; size = 0; }
        let buf = b ? (rem ? Buffer.concat([rem, b]) : b) : rem; if (!buf?.length) break; rem = null;
        binary ??= !o.a && !o.z && o.j !== 'text' && buf.subarray(0, 32768).includes(0); if (binary && (o.I || o.j === 'without-match')) break;
        let whole = buf; if (b) { const e = buf.lastIndexOf(eol); if (e < 0) { rem = buf; holdable(rem.length); continue; } whole = buf.subarray(0, e + 1); if (e + 1 < buf.length) rem = Buffer.from(buf.subarray(e + 1)); }
        buf = null; const lines = decode(whole).split(end); if (lines.at(-1) === '') lines.pop();
        for (let l of lines) {
          line++; const at = offset; if (o.b) offset += encode(l).length + 1; if (l.endsWith('\r') && kind !== 'P' && process.platform === 'win32') l = l.slice(0, -1);
          const m = find(l);
          if (!!m !== !!o.v) {
            count++; found = true; if (o.q) { done = true; break; } if (o.l || o.L) { done = true; break; }
            if (binary && !quiet) { await flush(); say(`${shown}: binary file matches`); done = true; break; }
            if (!quiet) {
              if ((before || after) && !o['!'] && printed && (lastShown === 0 || line - held.length > lastShown + 1)) out += `${c(36, '--')}\n`;
              for (const h of held.splice(0)) if (!o.o) put(h[0], h[1], h[2], '-'); printed = true;
              if (o.o) { if (!o.v) for (let k = m; k; k = find(l, k.index + k[0].length || k.index + 1)) { if (k[0]) put(c('01;31', k[0]), line, o.b ? at + encode(l.slice(0, k.index)).length : 0, ':'); else { const nx = k.index + 1; if (nx > l.length) break; k = Object.assign([''], { index: nx - 0 }); k.index = nx; const z = find(l, nx); if (!z) break; if (z[0]) put(c('01;31', z[0]), line, at, ':'); k = z; } } } else if (colour && !o.v) { let r = ''; let p = 0; for (let k = m; k; k = find(l, p)) { if (!k[0]) break; r += l.slice(p, k.index) + c('01;31', k[0]); p = k.index + k[0].length; } put(r + l.slice(p), line, at, ':'); } else put(l, line, at, ':');
              lastShown = line; left = after;
            }
            if (count >= most) { done = !left; if (done) break; }
          } else if (!quiet) { if (left > 0) { if (!o.o) put(l, line, at, '-'); lastShown = line; left--; if (!left && count >= most) { done = true; break; } } else if (before) { held.push([l, line, at]); if (held.length > before) held.shift(); } else if (count >= most) { done = true; break; } }
          if (count >= most && !!find(l) !== !!o.v && lastShown !== line) { done = true; break; }
        }
        await flush(); if (!b) break;
      }
      await flush();
    } finally { s.drop(); }
    if (o.q) return;
    if (o.l && count) await sh.print(st, `${c(35, shown)}${o.Z ? '\0' : '\n'}`); else if (o.L && !count) { await sh.print(st, `${c(35, shown)}${o.Z ? '\0' : '\n'}`); } else if (o.c && !o.l && !o.L) await sh.print(st, `${named ? `${shown}:` : ''}${count}\n`);
  };
  const walk = async (dir, shown) => {
    let list; try { list = fs.readdirSync(path.resolve(st.cwd, dir), { withFileTypes: true }); } catch (e) { if (!o.s) say(`${shown || dir}: ${problem(e)}`); wrong = true; return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name); const s = shown === '' ? e.name : shown.endsWith('/') ? shown + e.name : `${shown}/${e.name}`; let isDir = e.isDirectory();
      if (e.isSymbolicLink()) { if (!o.R) continue; try { isDir = fs.statSync(path.resolve(st.cwd, p)).isDirectory(); } catch { continue; } }
      if (isDir) { if (!notDirs.some((g) => g.test(e.name))) await walk(p, s); } else if ((!only.length || only.some((g) => g.test(e.name))) && !not.some((g) => g.test(e.name)) && (e.isFile() || e.isSymbolicLink())) await file(p, s);
      if (o.q && found) return;
    }
  };
  for (const f of rest) {
    let isDir = false; try { isDir = f !== '-' && fs.statSync(path.resolve(st.cwd, f)).isDirectory(); } catch { /* file() says it */ }
    if (isDir && deep) await walk(f, bare ? '' : f); else if (f === '-' || ((!only.length || only.some((g) => g.test(path.basename(f)))) && !not.some((g) => g.test(path.basename(f))))) await file(f, f);
    if (o.q && found) return 0;
  }
  return wrong ? 2 : found ? 0 : 1;
}
