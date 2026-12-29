// cut, expr, dirname, basename and the checksums. Built from canon/harbour-os/commands.md.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { FileStream, holdable } from '../streams.js';
import { problem } from '../shell.js';
import { decode, encode } from '../text.js';
import { options, Usage } from './options.js';
import { polite } from './lines.js';
import { regex } from './regex.js';

export const cut = polite('cut', 1, async (sh, st, args) => {
  const [o, files] = options('cut', args, 'snz', 'bcdf', { 'bytes=': 'b', 'characters=': 'c', 'delimiter=': 'd', 'fields=': 'f', complement: '!', 'only-delimited': 's', 'output-delimiter=': 'O', 'zero-terminated': 'z' }); const help = "\nTry 'cut --help' for more information.";
  const kinds = ['b', 'c', 'f'].filter((k) => o[k] !== undefined); if (!kinds.length) throw new Usage(`you must specify a list of bytes, characters, or fields${help}`); if (kinds.length > 1) throw new Usage(`only one list may be specified${help}`); const k = kinds[0];
  if (o.d !== undefined && k !== 'f') throw new Usage(`an input delimiter may be specified only when operating on fields${help}`); if (o.d !== undefined && [...o.d].length > 1) throw new Usage(`the delimiter must be a single character${help}`);
  const list = o[k].split(/[, ]/).map((r) => { const m = /^(\d*)(-?)(\d*)$/.exec(r); if (!m || r === '' || r === '-') throw new Usage(`invalid ${k === 'f' ? 'field' : 'byte/character position'}${r === '-' ? ' range with no endpoint: -' : ` value ‘${r}’`}${help}`); if (m[1] === '0' || (!m[2] && Number(m[1]) === 0)) throw new Usage(`${k === 'f' ? 'fields' : 'byte/character positions'} are numbered from 1${help}`); const a = Number(m[1] || 1); const b = m[2] ? (m[3] ? Number(m[3]) : Infinity) : a; if (b < a) throw new Usage(`invalid decreasing range${help}`); return [a, b]; });
  const want = (n) => list.some(([a, b]) => n >= a && n <= b) !== !!o['!']; const d = o.d ?? '\t'; const end = o.z ? 0 : 10; const e = String.fromCharCode(end); let code = 0; let buf = '';
  const flush = async () => { if (buf) { const b = encode(buf); buf = ''; const w = sh.print(st, b); if (w) await w; } };
  for (const f of files.length ? files : ['-']) {
    let s; try { s = f === '-' ? st.fds.get(0)?.keep() : new FileStream(path.resolve(st.cwd, f), 'r'); if (!s) continue; for (;;) { if (!s.back) await flush(); const l = await s.until(end); if (!l) break; const t = decode(l.bytes); if (k === 'f') { if (!t.includes(d)) { if (!o.s) buf += t + e; continue; } buf += t.split(d).filter((_, i) => want(i + 1)).join(o.O ?? d) + e; } else if (o.O !== undefined && !o['!']) { const c = [...t]; const merged = [...list].sort((a, b) => a[0] - b[0]); buf += merged.map(([a, b]) => c.slice(a - 1, b).join('')).filter(Boolean).join(o.O) + e; } else if (/^[\x00-\x7f]*$/.test(t)) buf += [...t].filter((_, i) => want(i + 1)).join('') + e; else buf += decode(l.bytes.filter((_, i) => want(i + 1))) + e; } } catch (x) { if (x.code === 'EPIPE') throw x; sh.say(st, `cut: ${f}: ${problem(x)}\n`); code = 1; } finally { s?.drop(); }
  }
  await flush(); return code;
});

const slashes = (s) => (s === '' ? '' : s.replace(/\/+$/, '') || '/');
export const dirname = polite('dirname', 1, async (sh, st, args) => { const [o, l] = options('dirname', args, 'z', '', { zero: 'z' }); if (!l.length) throw new Usage("missing operand\nTry 'dirname --help' for more information."); await sh.print(st, l.map((s) => { const t = slashes(s); const i = t.lastIndexOf('/'); return (i < 0 ? '.' : slashes(t.slice(0, i)) || '/') + (o.z ? '\0' : '\n'); }).join('')); return 0; });
export const basename = polite('basename', 1, async (sh, st, args) => { const first = args.findIndex((a) => a[0] !== '-'); const plain = first > 0 && args[0] === '--' ? args.slice(1) : args; const [o, l] = options('basename', plain, 'az', 's', { multiple: 'a', 'suffix=': 's', zero: 'z' }); if (!l.length) throw new Usage("missing operand\nTry 'basename --help' for more information."); if (!o.a && o.s === undefined && l.length > 2) throw new Usage(`extra operand ‘${l[2]}’\nTry 'basename --help' for more information.`); const many = o.a || o.s !== undefined; const suffix = o.s ?? (many ? '' : l[1] ?? ''); await sh.print(st, (many ? l : l.slice(0, 1)).map((s) => { const t = slashes(s); let b = t === '/' ? '/' : t.slice(t.lastIndexOf('/') + 1); if (suffix && b !== suffix && b.endsWith(suffix)) b = b.slice(0, -suffix.length); return b + (o.z ? '\0' : '\n'); }).join('')); return 0; });

export async function expr(sh, st, args) {
  const fail = (m) => { throw new Usage(m); }; let i = args[0] === '--' ? 1 : 0; const isInt = (s) => /^-?\d+$/.test(s); const int = (s) => (isInt(s) ? BigInt(s) : fail('non-integer argument')); const no = (s) => s === '' || /^-?0+$/.test(s);
  const match = (s, p) => { const r = regex(p); const m = new RegExp(`^(?:${r.source})`, 'u').exec(s); return /\\\(/.test(p) ? m?.[1] ?? '' : String(m ? [...m[0]].length : 0); };
  const prim = () => { const a = args[i++]; if (a === undefined) fail(`syntax error: missing argument after ‘${args[i - 2]}’`); if (a === '(') { const v = or(); if (args[i++] !== ')') fail(`syntax error: expecting ')' after ‘${args[i - 2]}’`); return v; } if (a === 'length') return String([...prim()].length); if (a === 'match') return match(prim(), prim()); if (a === 'index') { const s = prim(); const c = prim(); const k = [...s].findIndex((x) => c.includes(x)); return String(k + 1); } if (a === 'substr') { const s = [...prim()]; const p = Number(prim()); const n = Number(prim()); return p > 0 && n > 0 ? s.slice(p - 1, p - 1 + n).join('') : ''; } return a; };
  const colon = () => { let l = prim(); while (args[i] === ':') { i++; l = match(l, prim()); } return l; };
  const mul = () => { let l = colon(); while (['*', '/', '%'].includes(args[i])) { const o = args[i++]; const r = int(colon()); const a = int(l); if (o !== '*' && r === 0n) fail('division by zero'); l = String(o === '*' ? a * r : o === '/' ? a / r : a % r); } return l; };
  const add = () => { let l = mul(); while (['+', '-'].includes(args[i])) { const o = args[i++]; const r = int(mul()); l = String(o === '+' ? int(l) + r : int(l) - r); } return l; };
  const cmp = () => { let l = add(); while (['<', '<=', '=', '==', '!=', '>=', '>'].includes(args[i])) { const o = args[i++]; const r = add(); const c = isInt(l) && isInt(r) ? (BigInt(l) < BigInt(r) ? -1 : BigInt(l) > BigInt(r) ? 1 : 0) : l < r ? -1 : l > r ? 1 : 0; l = ({ '<': c < 0, '<=': c <= 0, '=': c === 0, '==': c === 0, '!=': c !== 0, '>=': c >= 0, '>': c > 0 })[o] ? '1' : '0'; } return l; };
  const and = () => { let l = cmp(); while (args[i] === '&') { i++; const r = cmp(); l = no(l) || no(r) ? '0' : l; } return l; }; const or = () => { let l = and(); while (args[i] === '|') { i++; const r = and(); l = no(l) ? (no(r) ? '0' : r) : l; } return l; };
  try { if (!args.length) fail("missing operand\nTry 'expr --help' for more information."); const v = or(); if (i < args.length) fail(`syntax error: unexpected argument ‘${args[i]}’`); await sh.print(st, `${v}\n`); return no(v) ? 1 : 0; } catch (e) { if (!(e instanceof Usage)) throw e; sh.say(st, `expr: ${e.message}\n`); return 2; }
}

const sum = (name, algorithm) => polite(name, 1, async (sh, st, args) => {
  const [o, files] = options(name, args, 'bctwz', '', { check: 'c', quiet: 'q', status: 'S', binary: 'b', text: 't', warn: 'w', zero: 'z' }); let code = 0; const hash = async (f) => { const h = createHash(algorithm); const s = f === '-' ? st.fds.get(0).keep() : new FileStream(path.resolve(st.cwd, f), 'r'); try { for (let b; (b = await s.read());) h.update(b); } finally { s.drop(); } return h.digest('hex'); };
  for (const f of files.length ? files : ['-']) {
    try {
      if (!o.c) { await sh.print(st, `${await hash(f)} ${o.b ? '*' : ' '}${f}${o.z ? '\0' : '\n'}`); continue; }
      let bad = 0; let gone = 0; for (const l of (f === '-' ? decode(await st.fds.get(0).all()) : fs.readFileSync(path.resolve(st.cwd, f), 'utf8')).split('\n')) { const m = /^([0-9a-fA-F]+) [ *](.*)$/.exec(l); if (!m) continue; let h = null; try { h = await hash(m[2]); } catch (e) { sh.say(st, `${name}: ${m[2]}: ${problem(e)}\n`); gone++; if (!o.S) await sh.print(st, `${m[2]}: FAILED open or read\n`); continue; } const ok = h === m[1].toLowerCase(); if (!ok) bad++; if (!o.S && !(ok && o.q)) await sh.print(st, `${m[2]}: ${ok ? 'OK' : 'FAILED'}\n`); }
      if (gone && !o.S) sh.say(st, `${name}: WARNING: ${gone} listed file${gone > 1 ? 's' : ''} could not be read\n`); if (bad && !o.S) sh.say(st, `${name}: WARNING: ${bad} computed checksum${bad > 1 ? 's' : ''} did NOT match\n`); if (bad || gone) code = 1;
    } catch (e) { sh.say(st, `${name}: ${f}: ${problem(e)}\n`); code = 1; }
  }
  return code;
});
export const md5sum = sum('md5sum', 'md5'); export const sha1sum = sum('sha1sum', 'sha1'); export const sha256sum = sum('sha256sum', 'sha256'); export const sha512sum = sum('sha512sum', 'sha512');

export const paste = polite('paste', 1, async (sh, st, args) => {
  const [o, files] = options('paste', args, 'sz', 'd', { serial: 's', 'delimiters=': 'd', 'zero-terminated': 'z' }); const d = o.d === undefined ? ['\t'] : [...o.d.replace(/\\([nt0\\])/g, (_, c) => ({ n: '\n', t: '\t', 0: '\0', '\\': '\\' }[c]))]; const sep = (i) => (d.length ? d[i % d.length].replace('\0', '') : ''); const e = o.z ? '\0' : '\n';
  const all = []; let code = 0;
  try {
    for (const f of files.length ? files : ['-']) { try { const s = f === '-' ? st.fds.get(0).keep() : new FileStream(path.resolve(st.cwd, f), 'r'); all.push(s); if (f !== '-') await s.ready(); } catch (x) { sh.say(st, `paste: ${f}: ${problem(x)}\n`); return 1; } }
    const next = async (s) => { const l = await s.until(e.charCodeAt(0)); return l && decode(l.bytes); };
    let out = ''; const flush = async () => { const b = encode(out); out = ''; if (b.length) { const w = sh.print(st, b); if (w) await w; } };
    if (o.s) for (const s of all) { for (let i = 0, l; (l = await next(s)) !== null; i++) { out += (i ? sep(i - 1) : '') + l; if (out.length > 16384 || !s.back) await flush(); } out += e; } else for (;;) {
      const row = []; for (const s of all) row.push(await next(s));
      if (row.every((l) => l === null)) break;
      out += row.map((l, i) => (l ?? '') + (i < all.length - 1 ? sep(i) : '')).join('') + e;
      if (out.length > 16384 || all.some((s) => !s.back)) await flush();
    }
    await flush();
  } finally { for (const s of all) s.drop(); }
  return code;
});
const split = (t, e) => { const l = t.split(e); if (l.at(-1) === '') l.pop(); return l; };

export const od = polite('od', 1, async (sh, st, args) => {
  const [o, files] = options('od', args, 'bcdoxv', 'AtNjw', { 'address-radix=': 'A', 'format=': 't', 'read-bytes=': 'N', 'skip-bytes=': 'j', 'output-duplicates': 'v', 'width=': 'w' }); const short = { b: 'o1', c: 'c', d: 'u2', o: 'o2', x: 'x2' }; const types = o.list.flatMap(([c, v]) => (c === 't' ? v.match(/[acdfoux]\d*[CSILz]*/g) ?? [v] : short[c] ? [short[c]] : [])); if (!types.length) types.push('o2');
  const parts = []; let need = o.N === undefined ? Infinity : Number(o.j ?? 0) + Number(o.N); // no further, for a file without an end
  for (const f of files.length ? files : ['-']) { let s; try { s = f === '-' ? st.fds.get(0).keep() : new FileStream(path.resolve(st.cwd, f), 'r'); for (let b, size = 0; need > 0 && (b = await s.read());) { if (b.length > need) { s.unread(b.subarray(need)); b = b.subarray(0, need); } need -= b.length; holdable(size += b.length); parts.push(Buffer.from(b)); } } catch (x) { sh.say(st, `od: ${f}: ${problem(x)}\n`); return 1; } finally { s?.drop(); } } let b = Buffer.concat(parts); const skip = Number(o.j ?? 0); b = b.subarray(skip, o.N === undefined ? undefined : skip + Number(o.N)); const wide = Number(o.w ?? 16);
  const forms = types.map((t) => { const m = /^([acdoux])(\d*)([CSIL]?)$/.exec(t); const n = m && (m[1] === 'c' || m[1] === 'a' ? 1 : Number(m[2]) || { C: 1, S: 2, I: 4, L: 8 }[m[3]] || 4); if (!m || m[1] === 'a' || ![1, 2, 4, 8].includes(n)) throw new Usage(`type '${t}' is not supported by Harbour's bash`); return { k: m[1], n, w: m[1] === 'c' ? 3 : { x: 2 * n, o: [3, 6, 0, 11][n - 1] || 22, u: [3, 5, 0, 10][n - 1] || 20, d: [4, 6, 0, 11][n - 1] || 20 }[m[1]] }; }); const most = Math.max(...forms.map((f) => (f.w + 1) * (8 / f.n)));
  const at = (n) => (o.A === 'n' ? '' : (n + skip).toString({ d: 10, x: 16, o: 8 }[o.A ?? 'o'] ?? 8).padStart(o.A === 'x' ? 6 : 7, '0')); const special = { 0: '\\0', 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n', 11: '\\v', 12: '\\f', 13: '\\r' }; let out = ''; let before = null; let starred = false;
  for (let i = 0; i < b.length; i += wide) { const row = b.subarray(i, i + wide); if (!o.v && before && row.length === wide && row.equals(before)) { if (!starred) out += '*\n'; starred = true; continue; } before = row; starred = false; forms.forEach((f, k) => { let l = k ? ' '.repeat(at(i).length) : at(i); const pad = most / (8 / f.n); for (let j = 0; j < row.length; j += f.n) { const c = Buffer.alloc(f.n); row.copy(c, 0, j, j + f.n); let v = 0n; for (let z = f.n - 1; z >= 0; z--) v = v * 256n + BigInt(c[z]); let s; if (f.k === 'c') s = special[c[0]] ?? (c[0] > 31 && c[0] < 127 ? String.fromCharCode(c[0]) : c[0].toString(8).padStart(3, '0')); else if (f.k === 'd') s = String(BigInt.asIntN(f.n * 8, v)); else { s = v.toString({ x: 16, o: 8, u: 10 }[f.k]); if (f.k !== 'u') s = s.padStart(f.w, '0'); } l += s.padStart(pad); } out += `${l}\n`; }); }
  if (o.A !== 'n') out += `${at(b.length)}\n`; await sh.print(st, out); return 0;
});

/** Prints a line as soon as it is full, so that it also works on one that never ends. Counts bytes, as the original does. */
export const fold = polite('fold', 1, async (sh, st, args) => {
  const [o, files] = options('fold', args.map((a) => (/^-\d+$/.test(a) ? `-w${a.slice(1)}` : a)), 'bs', 'w', { bytes: 'b', spaces: 's', 'width=': 'w' });
  const width = o.w === undefined ? 80 : /^\d+$/.test(o.w) ? Number(o.w) : 0;
  if (!(width > 0 && width < 2 ** 24)) throw new Usage(`invalid number of columns: ‘${o.w}’`);
  const after = (col, c) => (o.b ? col + 1 : c === 9 ? col + 8 - (col % 8) : c === 8 ? Math.max(0, col - 1) : c === 13 ? 0 : col + 1);
  let code = 0;
  for (const f of files.length ? files : ['-']) {
    let s;
    try {
      s = f === '-' ? st.fds.get(0)?.keep() : new FileStream(path.resolve(st.cwd, f), 'r');
      if (!s) continue;
      let line = []; let col = 0; let out = [];
      const flush = async () => { if (!out.length) return; const b = Buffer.from(out); out = []; const w = sh.print(st, b); if (w) await w; };
      const put = (bytes) => { for (const c of bytes) out.push(c); };
      for (let b; (b = await s.read());) {
        for (const c of b) {
          if (c === 10) { put(line); out.push(10); line = []; col = 0; continue; }
          while (after(col, c) > width && line.length) {
            const blank = o.s ? Math.max(line.lastIndexOf(32), line.lastIndexOf(9)) : -1;
            put(blank < 0 ? line : line.slice(0, blank + 1)); out.push(10);
            line = blank < 0 ? [] : line.slice(blank + 1); col = line.reduce(after, 0);
          }
          line.push(c); col = after(col, c);
          holdable(line.length);
          if (out.length >= 65536) await flush();
        }
        await flush();
      }
      put(line); await flush();
    } catch (x) {
      if (x.code === 'EPIPE' || x.code === 'ENOBUFS') throw x;
      sh.say(st, `fold: ${f}: ${problem(x)}\n`); code = 1;
    } finally { s?.drop(); }
  }
  return code;
});
