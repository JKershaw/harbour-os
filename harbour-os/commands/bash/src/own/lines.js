// sort, uniq, wc, base64. Built from canon/harbour-os/commands.md.
import fs from 'node:fs';
import path from 'node:path';
import { FileStream, Nothing } from '../streams.js';
import { problem } from '../shell.js';
import { pour } from '../library.js';
import { decode, encode } from '../text.js';
import { options, Usage } from './options.js';

const input = async (st, f) => { if (f === '-') return (await st.fds.get(0)?.all()) ?? Buffer.alloc(0); return fs.readFileSync(path.resolve(st.cwd, f)); };
/** Turns a mistake in the options into the message and the exit code of the original. */
export const polite = (name, code, fn) => async (sh, st, args, t) => { try { return await fn(sh, st, args, t); } catch (e) { if (!(e instanceof Usage)) throw e; sh.say(st, `${name}: ${e.message}\n`); return code; } };

export const sort = polite('sort', 2, async (sh, st, args) => {
  const [o, files] = options('sort', args, 'bdfghinMRrVcCmsuz', 'kotST', { 'ignore-leading-blanks': 'b', 'dictionary-order': 'd', 'ignore-case': 'f', 'general-numeric-sort': 'g', 'human-numeric-sort': 'h', 'numeric-sort': 'n', 'month-sort': 'M', 'random-sort': 'R', reverse: 'r', 'version-sort': 'V', check: 'c', 'key=': 'k', merge: 'm', 'output=': 'o', stable: 's', 'field-separator=': 't', unique: 'u', 'zero-terminated': 'z', 'parallel=': 'T', 'buffer-size=': 'S' });
  const end = o.z ? '\0' : '\n'; let sep = o.t; if (sep === '\\0') sep = '\0'; if (sep !== undefined && [...sep].length !== 1) throw new Usage(sep ? `multi-character tab ‘${sep}’` : 'empty tab');
  const flags = 'bdfghiMnRrV'; const globals = [...flags].filter((c) => o[c]).join('');
  const keys = o.list.filter(([c]) => c === 'k').map(([, v]) => { const m = /^(\d+)(?:\.(\d+))?([a-zA-Z]*)(?:,(\d+)(?:\.(\d+))?([a-zA-Z]*))?$/.exec(v); if (!m || m[1] === '0') throw new Usage(m ? `-: invalid field specification ‘${v}’`.replace('-: ', '') : `invalid number at field start: invalid count at start of ‘${v}’`); const own = m[3] + (m[6] ?? ''); return { f: Number(m[1]), c: Number(m[2] ?? 1), F: m[4] ? Number(m[4]) : 0, C: Number(m[5] ?? 0), o: own || globals, bs: (own ? m[3] : globals).includes('b'), be: (own ? m[6] ?? '' : globals).includes('b') }; });
  const spans = (l) => { const r = []; if (sep !== undefined) { let p = 0; for (;;) { const e = l.indexOf(sep, p); if (e < 0) { r.push([p, l.length]); break; } r.push([p, e]); p = e + 1; } } else { let p = 0; while (p < l.length) { let e = p; while (e < l.length && /[ \t]/.test(l[e])) e++; while (e < l.length && !/[ \t]/.test(l[e])) e++; r.push([p, e]); p = e; } } return r; };
  const cut = (l, k) => { const s = spans(l); if (k.f > s.length) return ''; let a = s[k.f - 1][0]; if (k.bs) while (/[ \t]/.test(l[a] ?? '')) a++; a = Math.min(a + k.c - 1, l.length); let b = l.length; if (k.F) { if (k.F <= s.length) { if (k.C) { b = s[k.F - 1][0]; if (k.be) while (/[ \t]/.test(l[b] ?? '')) b++; b = Math.min(b + k.C, l.length); } else [, b] = s[k.F - 1]; } } return l.slice(a, Math.max(a, b)); };
  const num = (s) => { const m = /^\s*(-?\d*\.?\d*)/.exec(s); return Number(m[1]) || 0; }; const human = (s) => { const m = /^\s*(-?)(\d*\.?\d*)([kKMGTPEZY]?)/.exec(s); return [m[1] ? -1 : 1, ' KMGTPEZY'.indexOf(m[3].toUpperCase() || ' '), Number(m[2]) || 0]; };
  const bytes = (a, b) => (a === b ? 0 : Buffer.compare(encode(a), encode(b))); const plain = (a, b) => (a < b ? -1 : a > b ? 1 : 0); const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']; const seed = Math.random() * 1e9; const hash = (s) => { let h = seed | 0; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h; };
  const by = (f) => {
    let clean = (s) => s; if (f.includes('d')) clean = (s) => s.replace(/[^\p{L}\p{N} \t]/gu, ''); if (f.includes('f')) { const c = clean; clean = (s) => c(s).toUpperCase(); } if (f.includes('b')) { const c = clean; clean = (s) => c(s.replace(/^[ \t]+/, '')); }
    let g = (s) => clean(s); let cmp = (a, b) => (/^[\x00-\x7f]*$/.test(a + b) ? plain(a, b) : bytes(a, b));
    if (f.includes('n')) { g = num; cmp = (a, b) => a - b; } else if (f.includes('g')) { g = (s) => { const v = parseFloat(s); return Number.isNaN(v) ? -Infinity : v; }; cmp = plain; } else if (f.includes('h')) { g = human; cmp = (a, b) => (a[2] === 0 ? 0 : a[0]) - (b[2] === 0 ? 0 : b[0]) || (a[0] < 0 ? -1 : 1) * (a[1] - b[1] || a[2] - b[2]); } else if (f.includes('M')) { g = (s) => months.indexOf(s.trim().slice(0, 3).toUpperCase()); cmp = (a, b) => a - b; } else if (f.includes('V')) cmp = version; else if (f.includes('R')) { g = hash; cmp = (a, b) => a - b; }
    return [g, f.includes('r') ? (a, b) => -cmp(a, b) : cmp];
  };
  const tests = keys.length ? keys.map((k) => { const [g, cmp] = by(k.o); return [(l) => g(cut(l, k)), cmp]; }) : [by(globals)];
  const raw = (a, b) => (/^[\x00-\x7f]*$/.test(a + b) ? plain(a, b) : bytes(a, b)); const lastResort = keys.length || /[bdfghiMnV]/.test(globals); const compare = (a, b, only) => { for (let i = 0; i < tests.length; i++) { const c = tests[i][1](a.k[i], b.k[i]); if (c) return c; } if (only || o.u || o.s || !lastResort) return 0; return o.r ? -raw(a.l, b.l) : raw(a.l, b.l); };
  const lines = [];
  for (const f of files.length ? files : ['-']) { let t; try { t = decode(await input(st, f)); } catch (e) { sh.say(st, `sort: ${e.code === 'EISDIR' ? 'read failed' : 'cannot read'}: ${f}: ${problem(e)}\n`); return 2; } const l = t.split(end); if (l.at(-1) === '') l.pop(); for (const x of l) lines.push({ l: x, k: tests.map(([g]) => g(x)) }); }
  if (o.c || o.C) { for (let i = 1; i < lines.length; i++) { const c = compare(lines[i - 1], lines[i]); if (c > 0 || (o.u && c === 0)) { if (!o.C) sh.say(st, `sort: ${files[0] ?? '-'}:${i + 1}: disorder: ${lines[i].l}\n`); return 1; } } return 0; }
  lines.sort((a, b) => compare(a, b)); let out = lines; if (o.u) out = lines.filter((x, i) => !i || compare(lines[i - 1], x, true) !== 0);
  const b = encode(out.map((x) => x.l + end).join('')); if (o.o) { try { fs.writeFileSync(path.resolve(st.cwd, o.o), b); } catch (e) { sh.say(st, `sort: open failed: ${o.o}: ${problem(e)}\n`); return 2; } } else await pour(sh, st, b); return 0;
});
/** Numbers inside text count as numbers: v1.9 before v1.10. */
export function version(a, b) { const order = (c) => (c === undefined ? 0 : c === '~' ? -1 : /[A-Za-z]/.test(c) ? c.charCodeAt(0) : c.charCodeAt(0) + 256); let i = 0; let j = 0; while (i < a.length || j < b.length) { while ((i < a.length && !/\d/.test(a[i])) || (j < b.length && !/\d/.test(b[j]))) { const x = /\d/.test(a[i] ?? '') ? 0 : order(a[i]); const y = /\d/.test(b[j] ?? '') ? 0 : order(b[j]); if (x !== y) return x - y; i++; j++; } const p = /^\d*/.exec(a.slice(i))[0]; const q = /^\d*/.exec(b.slice(j))[0]; i += p.length; j += q.length; const x = BigInt(p || 0); const y = BigInt(q || 0); if (x !== y) return x < y ? -1 : 1; } return a < b ? -1 : a > b ? 1 : 0; }

export const uniq = polite('uniq', 1, async (sh, st, args) => {
  const [o, files] = options('uniq', args, 'cdDiuz', 'fsw', { count: 'c', repeated: 'd', 'skip-fields=': 'f', 'ignore-case': 'i', 'skip-chars=': 's', unique: 'u', 'zero-terminated': 'z', 'check-chars=': 'w' }); const end = o.z ? 0 : 10; const e = o.z ? '\0' : '\n';
  let s; try { s = files[0] && files[0] !== '-' ? new FileStream(path.resolve(st.cwd, files[0]), 'r') : st.fds.get(0).keep(); } catch (x) { sh.say(st, `uniq: ${files[0]}: ${problem(x)}\n`); return 1; }
  const to = files[1] ? new FileStream(path.resolve(st.cwd, files[1]), 'w') : null; const key = (l) => { if (o.f) l = l.replace(new RegExp(`^(?:[ \\t]*[^ \\t]+){0,${Number(o.f)}}`), ''); if (o.s) l = l.slice(Number(o.s)); if (o.w) l = l.slice(0, Number(o.w)); return o.i ? l.toLowerCase() : l; };
  let prev = null; let k; let n = 0; let buf = ''; const flush = async () => { if (!buf) return; const b = encode(buf); buf = ''; if (to) to.write(b); else { const w = sh.print(st, b); if (w) await w; } }; const put = () => { if (prev === null || o.D || (o.d && n < 2) || (o.u && n > 1)) return; buf += `${o.c ? `${String(n).padStart(7)} ` : ''}${prev}${e}`; };
  try { for (;;) { if (!s.back) await flush(); const l = await s.until(end); if (!l) break; const t = decode(l.bytes); const x = key(t); if (prev !== null && x === k) { n++; if (o.D) buf += (n === 2 ? prev + e : '') + t + e; } else { put(); prev = t; k = x; n = 1; } } put(); await flush(); } finally { s.drop(); to?.drop(); } return 0;
});

export const wc = polite('wc', 1, async (sh, st, args) => {
  const [o, files] = options('wc', args, 'lwcmL', '', { lines: 'l', words: 'w', bytes: 'c', chars: 'm', 'max-line-length': 'L', 'files0-from=': '0' }); if (o[0]) throw new Usage('--files0-from is not supported');
  const want = ['l', 'w', 'm', 'c', 'L'].filter((c) => o[c]); if (!want.length) want.push('l', 'w', 'c'); const rows = []; const total = [0, 0, 0, 0, 0]; let code = 0; let width = 1; let size = 0; const list = files.length ? files : ['-'];
  for (const f of list) { try { const s = f === '-' ? st.fds.get(0) : fs.statSync(path.resolve(st.cwd, f)); if (f === '-' ? !s?.file : !s.isFile()) width = 7; else size += f === '-' ? fs.fstatSync(s.fd).size : s.size; } catch { /* said below */ } } if (want.length === 1 && list.length === 1) width = 1; else if (list.length === 1 && width === 7) width = 7; else width = Math.max(width, want.length === 1 && false ? 1 : String(size).length);
  for (const f of list) {
    let n = [0, 0, 0, 0, 0]; let failed = false; let s;
    try { s = f === '-' ? st.fds.get(0)?.keep() : new FileStream(path.resolve(st.cwd, f), 'r'); let inWord = false; let rest = []; const heavy = want.includes('m') || want.includes('L') || want.includes('w'); for (let b; s && (b = await s.read());) { n[3] += b.length; for (let i = b.indexOf(10); i >= 0; i = b.indexOf(10, i + 1)) n[0]++; if (heavy) { if (want.includes('L') || want.includes('m')) rest.push(b); for (const c of b) { if (c === 32 || (c >= 9 && c <= 13)) { inWord = false; continue; } /* what can't be printed neither starts a word nor ends one */ if (c < 32 || c === 127 || (c >= 0x80 && c < 0xc2) || c > 0xf4) continue; if (!inWord) n[1]++; inWord = true; } } } if (rest.length) { const t = decode(Buffer.concat(rest)); n[2] = [...t].length; for (const l of t.split('\n')) n[4] = Math.max(n[4], [...l.replace(/\t/g, '        ')].length); } rest = null; } catch (e) { sh.say(st, `wc: ${f}: ${problem(e)}\n`); code = 1; if (e.code !== 'EISDIR') failed = true; else n = [0, 0, 0, 0, 0]; } finally { s?.drop(); }
    if (failed) continue; rows.push([n, files.length ? f : '']); n.forEach((v, i) => { total[i] = i === 4 ? Math.max(total[i], v) : total[i] + v; });
  }
  if (list.length > 1) rows.push([total, 'total']); await sh.print(st, rows.map(([n, f]) => `${want.map((c) => String(n[{ l: 0, w: 1, m: 2, c: 3, L: 4 }[c]]).padStart(width)).join(' ')}${f ? ` ${f}` : ''}\n`).join('')); return code;
});

export const base64 = polite('base64', 1, async (sh, st, args) => {
  const [o, files] = options('base64', args, 'di', 'w', { decode: 'd', 'ignore-garbage': 'i', 'wrap=': 'w' }); const f = files[0] ?? '-'; const w = Number(o.w ?? 76);
  let s; try { s = f === '-' ? st.fds.get(0)?.keep() ?? new Nothing() : new FileStream(path.resolve(st.cwd, f), 'r'); } catch (e) { sh.say(st, `base64: ${f}: ${problem(e)}\n`); return 1; }
  const put = async (b) => { if (b.length) await pour(sh, st, b); };
  try {
    let held = o.d ? '' : Buffer.alloc(0); let line = '';
    for (let b; (b = await s.read());) {
      if (o.d) {
        const t = b.toString('latin1').replace(/\n/g, ''); held += o.i ? t.replace(/[^A-Za-z0-9+/=]/g, '') : t;
        const whole = held.slice(0, held.length - (held.length % 4)); const good = /^(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)*/.exec(whole)[0].length;
        await put(Buffer.concat((whole.slice(0, good).match(/[A-Za-z0-9+/]+=*/g) ?? []).map((p) => Buffer.from(p, 'base64')))); held = held.slice(good);
        if (good < whole.length) break;
        continue;
      }
      const all = held.length ? Buffer.concat([held, b]) : b; const n = all.length - (all.length % 3); held = Buffer.from(all.subarray(n));
      line += all.toString('base64', 0, n);
      if (!w) { await put(encode(line)); line = ''; continue; }
      const end = line.length - (line.length % w); await put(encode(line.slice(0, end).replace(new RegExp(`.{${w}}`, 'g'), '$&\n'))); line = line.slice(end);
    }
    if (o.d) { if (held) { await put(Buffer.from(/^[A-Za-z0-9+/]*/.exec(held)[0], 'base64')); sh.say(st, 'base64: invalid input\n'); return 1; } return 0; }
    line += held.toString('base64');
    await put(encode(w ? line.replace(new RegExp(`.{1,${w}}`, 'g'), '$&\n') : line));
  } catch (e) { if (e.code !== 'EISDIR') throw e; sh.say(st, `base64: ${f}: ${problem(e)}\n`); return 1; } finally { s.drop(); }
  return 0;
});
