// sed. Built from canon/harbour-os/commands.md. It prints each line as soon as it has dealt with it.
import fs from 'node:fs';
import path from 'node:path';
import { FileStream } from '../streams.js';
import { problem } from '../shell.js';
import { decode, encode } from '../text.js';
import { options, Usage } from './options.js';
import { regex, BadRegex } from './regex.js';

class SedError extends Error {}
function parse(pieces, ext) {
  const src = pieces.join('\n'); let i = 0; const fail = (m) => { throw new SedError(`-e expression #1, char ${Math.min(i, src.length)}: ${m}`); };
  const spaces = () => { while (/[ \t]/.test(src[i] ?? '')) i++; }; const number = () => { let s = ''; while (/\d/.test(src[i] ?? '')) s += src[i++]; return Number(s); };
  const until = (d, what, inRegex) => { let s = ''; let cls = false; for (;; i++) { const c = src[i]; if (c === undefined || (c === '\n' && inRegex && what[0] === 'u' && what.includes('address'))) { i = src.length; fail(what); } if (c === '\\') { const n = src[++i]; if (n === d && !(inRegex && /[|+?(){}]/.test(d))) s += inRegex && /[.*[\]^$]/.test(d) ? `\\${d}` : d === n ? d : ''; else if (n === '\n') s += inRegex ? '\n' : '\\\n'; else if (n === 'n' && inRegex) s += '\\n'; else s += `\\${n ?? ''}`; continue; } if (inRegex && c === '[' && !cls) { cls = true; s += c; if (src[i + 1] === '^') s += src[++i]; if (src[i + 1] === ']') s += src[++i]; continue; } if (cls && c === ']') cls = false; if (c === d && !(cls && d !== '/' && false)) { if (cls && inRegex) { s += c; continue; } i++; return s; } s += c; } };
  const re = (p, fl) => { if (p === '') return null; try { return regex(p, { ext, sed: true, icase: fl.includes('I') || fl.includes('i'), flags: `g${fl.includes('M') || fl.includes('m') ? 'm' : ''}` }); } catch (e) { if (e instanceof BadRegex) return fail(e.message); throw e; } };
  const address = () => {
    const c = src[i]; if (/\d/.test(c ?? '')) { const n = number(); spaces(); if (src[i] === '~') { i++; return { first: n, step: number() }; } return { n }; } if (c === '$') { i++; return { last: true }; }
    if (c === '/' || c === '\\') { if (c === '\\') i++; const d = src[i++]; const p = until(d, 'unterminated address regex', true); let fl = ''; while (/[IM]/.test(src[i] ?? '')) fl += src[i++]; return { re: re(p, fl) }; } return null;
  };
  const text = () => { spaces(); if (src[i] === '\\') { const at = ++i; spaces(); if (src[i] === '\n') i++; else if (src[i] !== undefined) i = at; else if (src[i] === undefined) fail('expected \\ after `a\', `c\' or `i\''); } else if (src[i] === undefined || src[i] === '\n') fail('expected \\ after `a\', `c\' or `i\''); let s = ''; while (i < src.length && src[i] !== '\n') { if (src[i] === '\\') { i++; if (i < src.length) s += src[i] === 't' ? '\t' : src[i]; i++; } else s += src[i++]; } i++; return `${s}\n`; };
  const label = () => { spaces(); let s = ''; while (i < src.length && src[i] !== '\n' && src[i] !== ';' && src[i] !== '}') s += src[i++]; return s.trim(); }; const file = () => { spaces(); let s = ''; while (i < src.length && src[i] !== '\n') s += src[i++]; if (!s) fail('missing filename in r/R/w/W commands'); return s; };
  const block = (depth) => {
    const list = [];
    for (;;) {
      while (/[\s;]/.test(src[i] ?? '')) i++; if (i >= src.length) { if (depth) { throw new SedError('-e expression #1, char 0: unmatched `{\''); } return list; }
      if (src[i] === '#') { while (i < src.length && src[i] !== '\n') i++; continue; } if (src[i] === '}') { if (!depth) { i++; fail('unexpected `}\''); } i++; return list; }
      const c = { a: address(), b: null, not: false }; spaces(); if (c.a && src[i] === ',') { i++; spaces(); if (src[i] === '+') { i++; c.b = { plus: number() }; } else if (src[i] === '~') { i++; c.b = { times: number() }; } else c.b = address(); if (!c.b) fail('unexpected `,\''); } if (c.a?.n === 0 && !c.b?.re) fail('invalid usage of line address 0'); spaces(); while (src[i] === '!') { c.not = true; i++; spaces(); }
      const k = src[i++]; c.k = k; if (k === undefined) fail('missing command');
      switch (k) {
        case '{': c.list = block(depth + 1); break;
        case 's': {
          const d = src[i++]; if (d === undefined || d === '\n' || d === '\\') fail('unterminated `s\' command'); const p = until(d, "unterminated `s' command", true); c.rep = replacement(until(d, "unterminated `s' command", false)); let fl = '';
          for (;;) { const f = src[i]; if (/\d/.test(f ?? '')) { c.nth = number(); if (!c.nth) fail('number option to `s\' command may not be zero'); } else if (/[gpiImM]/.test(f ?? '')) { fl += f; i++; } else if (f === 'e') fail("Harbour's sed can't run commands with s///e"); else if (f === 'w') { i++; c.w = file(); break; } else break; } spaces(); if (i < src.length && !/[;\n}#]/.test(src[i])) { i++; fail("unknown option to `s'"); }
          c.re = re(p, fl); const groups = c.re ? new RegExp(`${c.re.source}|`, c.re.unicode ? 'u' : '').exec('').length - 1 : 9; const beyond = c.rep.find((r) => r.g > groups); if (beyond) fail(`invalid reference \\${beyond.g} on \`s' command's RHS`); c.g = fl.includes('g'); c.p = fl.includes('p'); break;
        }
        case 'y': { const d = src[i++]; const un = (s) => [...s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\')]; const a = un(until(d, "unterminated `y' command")); const b = un(until(d, "unterminated `y' command")); if (a.length !== b.length) fail("strings for `y' command are different lengths"); c.map = new Map(a.map((x, j) => [x, b[j]])); break; }
        case 'a': case 'i': case 'c': c.text = text(); break;
        case ':': c.label = label(); if (!c.label) fail('":" lacks a label'); break; case 'b': case 't': case 'T': c.label = label(); break;
        case 'r': case 'R': case 'w': case 'W': c.file = file(); break; case 'q': case 'Q': case 'l': case 'L': spaces(); if (/\d/.test(src[i] ?? '')) c.code = number(); break;
        case 'd': case 'D': case 'p': case 'P': case 'n': case 'N': case 'g': case 'G': case 'h': case 'H': case 'x': case '=': case 'z': case 'F': break;
        case 'e': fail("Harbour's sed can't run commands with e"); break; default: fail(`unknown command: \`${k}'`);
      }
      if (!'{aic'.includes(k)) { spaces(); if (i < src.length && !/[;\n}#]/.test(src[i])) { i++; fail('extra characters after command'); } } list.push(c);
    }
  };
  return block(0);
}
function replacement(s) {
  const out = []; let t = ''; const push = (x) => { if (t) out.push(t); t = ''; out.push(x); };
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '&') push({ g: 0 }); else if (c === '\\') { const n = s[++i]; if (/\d/.test(n)) push({ g: Number(n) }); else if (/[ULulE]/.test(n)) push({ c: n }); else t += { n: '\n', t: '\t', r: '\r', f: '\f', v: '\v', a: '\x07' }[n] ?? n ?? '\\'; } else t += c; } if (t) out.push(t); return out;
}
function fill(rep, m) { let out = ''; let mode = null; let once = null; for (const r of rep) { if (r.c) { if (r.c === 'u' || r.c === 'l') once = r.c; else { mode = r.c === 'E' ? null : r.c; } continue; } let s = typeof r === 'string' ? r : m[r.g] ?? ''; if (mode === 'U') s = s.toUpperCase(); else if (mode === 'L') s = s.toLowerCase(); if (once && s) { s = (once === 'u' ? s[0].toUpperCase() : s[0].toLowerCase()) + s.slice(1); once = null; } out += s; } return out; }

export async function sed(sh, st, args) {
  const say = (s) => sh.say(st, `sed: ${s}\n`); let o; let files;
  try { [o, files] = options('sed', args, 'nErsuz', 'efl', { quiet: 'n', silent: 'n', 'expression=': 'e', 'file=': 'f', 'regexp-extended': 'E', 'in-place=?': 'i', separate: 's', unbuffered: 'u', 'null-data': 'z', posix: 'p', 'line-length=': 'l' }, 'i'); } catch (e) { if (!(e instanceof Usage)) throw e; say(e.message.replace(/\nTry[\s\S]*/, '\nUsage: sed [OPTION]... {script-only-if-no-other-script} [input-file]...')); return 1; }
  const pieces = []; for (const [c, v] of o.list) { if (c === 'e') pieces.push(v); else if (c === 'f') { try { pieces.push(decode(v === '-' ? await st.fds.get(0).all() : fs.readFileSync(path.resolve(st.cwd, v))).replace(/\n$/, '')); } catch (e) { say(`couldn't open file ${v}: ${problem(e)}`); return 1; } } }
  if (!pieces.length) { if (!files.length) { sh.say(st, 'Usage: sed [OPTION]... {script-only-if-no-other-script} [input-file]...\n'); return 1; } pieces.push(files.shift()); }
  let quiet = o.n; if (/^#n(\n|$)/.test(pieces[0])) quiet = true; let program; try { program = parse(pieces, o.E || o.r); } catch (e) { if (e instanceof SedError) { say(e.message); return 1; } throw e; }
  const flat = []; (function go(l) { for (const c of l) { flat.push(c); if (c.k === '{') { go(c.list); c.end = flat.length; } } }(program)); for (const c of flat) if ('btT'.includes(c.k) && c.label && !flat.some((x) => x.k === ':' && x.label === c.label)) { say(`can't find label for jump to \`${c.label}'`); return 4; }
  const eol = o.z ? 0 : 10; const end = o.z ? '\0' : '\n'; const outs = new Map(); const openOut = (f) => { if (!outs.has(f)) outs.set(f, f === '/dev/stdout' ? null : f === '/dev/stderr' ? st.fds.get(2) : new FileStream(path.resolve(st.cwd, f), 'w')); return outs.get(f); }; for (const c of flat) { if (c.w) openOut(c.w); if ('wW'.includes(c.k)) openOut(c.file); }
  let code = 0; if (!files.length) files = ['-']; const separate = o.i || o.s; const readers = new Map(); let sink = null; let buffer = '';
  // A last line without a newline gets one as soon as something is printed after it.
  let owed = false;
  const put = async (s) => { if (owed && s) { s = end + s; owed = false; } if (sink) { sink.push(s); return; } buffer += s; if (buffer.length > 16384) await flush(); }; const flush = async () => { if (!buffer) return; const b = encode(buffer); buffer = ''; const w = sh.print(st, b); if (w) await w; };
  let hold = ''; let lineNo = 0; let stop = false; let last; for (const c of flat) c.on = false;
  // Lines come one ahead, because $ has to know whether this is the last
  const group = async (names) => {
    let k = 0; let s = null; let name = '-';
    const open = async () => { for (; k < names.length; k++) { try { const f = names[k]; if (f === '-' || f === '/dev/stdin') return [st.fds.get(0)?.keep(), names[k++]]; const p = path.resolve(st.cwd, f); if (fs.statSync(p).isDirectory()) { say(o.i ? `couldn't edit ${f}: not a regular file` : `read error on ${f}: Is a directory`); code = 4; continue; } return [new FileStream(p, 'r'), names[k++]]; } catch (e) { say(`can't read ${names[k]}: ${problem(e)}`); code = 2; } } return null; };
    const pull = async () => { for (;;) { if (!s) { const x = await open(); if (!x?.[0]) return null; [s, name] = x; } if (buffer && !s.back) await flush(); const l = await s.until(eol); if (l) return { t: decode(l.bytes), whole: l.whole, name }; s.drop(); s = null; } };
    let ahead; const next = async () => { const l = ahead; if (l) ahead = await pull(); return l; };
    try {
      let space = null; let cur = null; let restart = false;
      ahead = await pull();
      while (!stop) {
        if (!restart) { cur = await next(); if (!cur) break; lineNo++; space = cur.t; } restart = false; const queue = []; let i = 0; let changed = false; let del = false;
        const tail = () => (cur.whole || ahead ? end : ''); const isLast = () => !ahead;
        const whole = async (text) => { const t = tail(); await put(text + t); if (!t) owed = true; };
        const one = (a) => { if (a.n !== undefined) return lineNo === a.n; if (a.last) return isLast(); if (a.step !== undefined) return a.step ? lineNo >= a.first && (lineNo - a.first) % a.step === 0 : lineNo === a.first; return test(a.re, space); };
        const test = (re, x) => { re ??= last; if (!re) throw new SedError('no previous regular expression'); last = re; re.lastIndex = 0; return re.test(x); };
        const hit = (c) => {
          if (!c.a) return true; if (!c.b) return one(c.a);
          if (!c.on) { if (c.a.n === 0 && !c.zero) { c.zero = true; c.on = true; } else { if (!one(c.a)) return false; c.from = lineNo; c.lastRe = false; if (c.b.plus !== undefined) { if (c.b.plus) c.on = true; return true; } if (c.b.times !== undefined) { c.on = c.b.times > 0 && lineNo % c.b.times !== 0; return true; } if (c.b.n !== undefined) { c.on = c.b.n > lineNo; return true; } if (c.b.last) { c.on = !isLast(); return true; } c.on = true; return true; } }
          if (c.b.plus !== undefined) { if (lineNo >= c.from + c.b.plus) c.on = false; } else if (c.b.times !== undefined) { if (lineNo % c.b.times === 0) c.on = false; } else if (c.b.n !== undefined) { if (lineNo > c.b.n) { c.on = false; return one(c.a); } if (lineNo === c.b.n) c.on = false; } else if (one(c.b)) c.on = false; return true;
        };
        const after = async () => { for (const q of queue.splice(0)) { if (q.text !== undefined) await put(q.text); else { try { await put(decode(fs.readFileSync(path.resolve(st.cwd, q.file)))); } catch { /* nothing to add, as in the original */ } } } };
        for (let steps = 0; i < flat.length; steps++) {
          if (steps > 1e8) throw new SedError('the script never ends'); const c = flat[i++]; if (c.k === ':') continue; if (hit(c) === c.not) { if (c.k === '{') i = c.end; continue; } const jump = () => { if (!c.label) i = flat.length; else i = flat.findIndex((x) => x.k === ':' && x.label === c.label); };
          if (c.k === 's') {
            const re = c.re ?? last; if (!re) throw new SedError('no previous regular expression'); last = re; let n = 0; let did = false; let r = ''; let p = 0; re.lastIndex = 0; let m;
            while (p <= space.length && (m = re.exec(space))) { n++; const e = m.index + m[0].length; const take = c.nth ? (c.g ? n >= c.nth : n === c.nth) : true; if (take) { r += space.slice(p, m.index) + fill(c.rep, m); p = e; did = true; if (!c.g) break; } if (m[0] === '') { if (m.index >= space.length) break; if (take) { r += space[m.index]; p = m.index + 1; } re.lastIndex = m.index + 1; if (did && space[p - 1] !== undefined && take) { /* the character was copied */ } } else { re.lastIndex = e; const save = re.lastIndex; re.lastIndex = e; const z = re.exec(space); if (z && z[0] === '' && z.index === e) { if (e >= space.length) break; re.lastIndex = e + 1; if (take && c.g) { r += space[e]; p = e + 1; } } else re.lastIndex = save; } }
            if (did) { space = r + space.slice(p); changed = true; if (c.p) await whole(space); if (c.w) { const f = openOut(c.w); if (f) f.write(encode(`${space}\n`)); else await put(space + end); } }
          } else if (c.k === 'd') { del = true; break; } else if (c.k === 'D') { const e = space.indexOf('\n'); if (e < 0) { del = true; break; } space = space.slice(e + 1); restart = true; del = true; break; } else if (c.k === 'p') await whole(space); else if (c.k === 'P') await put(space.split('\n')[0] + end);
          else if (c.k === 'n') { if (!ahead) { if (!quiet) await whole(space); await after(); del = true; stop = !separate; break; } if (!quiet) await put(space + end); await after(); cur = await next(); lineNo++; space = cur.t; } else if (c.k === 'N') { if (!ahead) { if (!quiet) await whole(space); await after(); del = true; stop = !separate; break; } await after(); cur = await next(); lineNo++; space += `\n${cur.t}`; }
          else if (c.k === 'g') space = hold; else if (c.k === 'G') space += `\n${hold}`; else if (c.k === 'h') hold = space; else if (c.k === 'H') hold += `\n${space}`; else if (c.k === 'x') [space, hold] = [hold, space]; else if (c.k === 'z') space = ''; else if (c.k === '=') await put(`${lineNo}\n`); else if (c.k === 'F') await put(`${cur.name}\n`);
          else if (c.k === 'y') space = [...space].map((x) => c.map.get(x) ?? x).join(''); else if (c.k === 'i') await put(c.text); else if (c.k === 'a') queue.push({ text: c.text }); else if (c.k === 'c') { if (!c.b || c.not || !c.on || c.b.n < lineNo) await put(c.text); del = true; break; } else if (c.k === 'r') queue.push({ file: c.file });
          else if (c.k === 'R') { if (!readers.has(c.file)) { try { readers.set(c.file, new FileStream(path.resolve(st.cwd, c.file), 'r')); } catch { readers.set(c.file, null); } } const l = await readers.get(c.file)?.until(10); if (l) queue.push({ text: `${decode(l.bytes)}\n` }); } else if (c.k === 'w' || c.k === 'W') { const f = openOut(c.file); const x = `${c.k === 'W' ? space.split('\n')[0] : space}\n`; if (f) f.write(encode(x)); else await put(x); }
          else if (c.k === 'b') jump(); else if (c.k === 't') { if (changed) { changed = false; jump(); } } else if (c.k === 'T') { if (!changed) jump(); changed = false; } else if (c.k === 'q' || c.k === 'Q') { if (c.k === 'q') { if (!quiet) await whole(space); await after(); } del = true; stop = true; code = c.code ?? code; break; }
          else if (c.k === 'l') { let t = ''; let w = 0; const lim = Number(c.code ?? o.l ?? 70); for (const b of encode(space)) { const x = { 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n', 11: '\\v', 12: '\\f', 13: '\\r', 92: '\\\\' }[b] ?? (b < 32 || b > 126 ? `\\${b.toString(8).padStart(3, '0')}` : String.fromCharCode(b)); if (lim > 1 && w + x.length > lim - 1) { t += '\\\n'; w = 0; } t += x; w += x.length; } await put(`${t}$\n`); }
        }
        if (!del && !quiet) await whole(space); await after();
      }
      if (stop && ahead && s && names.includes('-')) s.unread(encode(ahead.t + (ahead.whole ? end : '')));
    } finally { s?.drop(); }
  };
  try {
    if (!separate) await group(files); else for (const f of files) {
      if (o.i) { if (!fs.existsSync(path.resolve(st.cwd, f))) { say(`can't read ${f}: No such file or directory`); code = 2; continue; } sink = []; stop = false; lineNo = 0; owed = false; const p = path.resolve(st.cwd, f); if (fs.statSync(p).isDirectory()) { say(`couldn't edit ${f}: not a regular file`); code = 4; sink = null; continue; } await group([f]); if (typeof o.i === 'string') fs.copyFileSync(p, path.resolve(st.cwd, o.i.includes('*') ? path.join(path.dirname(f), o.i.replaceAll('*', path.basename(f))) : f + o.i)); fs.writeFileSync(p, encode(sink.join(''))); sink = null; for (const c of flat) { c.on = false; c.zero = false; } } else { lineNo = 0; await group([f]); }
      if (stop && !o.i) break;
    }
  } catch (e) { if (!(e instanceof SedError)) throw e; await flush(); say(e.message); code = 1; } finally { for (const f of outs.values()) if (f?.file) f.drop(); for (const r of readers.values()) r?.drop(); }
  await flush(); return code;
}
