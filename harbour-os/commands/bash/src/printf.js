// printf and echo. Built from canon/packs/shell-commands.md (bash).
import { unescapeC, rejoin } from './parse.js';
import { encode, quoteQ } from './text.js';

/** @returns {{ text: string, errors: string[] }} */
export function format(fmt, args, shown = 'printf') {
  const errors = []; let out = ''; let i = 0; let stop = false; const some = args.length > 0;
  const next = () => args[i++];
  const number = (s, float) => {
    if (s === undefined || s === '') return float ? 0 : 0n;
    if (/^['"]/.test(s)) { const c = s.codePointAt(1) ?? 0; return float ? c : BigInt(c); }
    const t = s.trim();
    if (float) { const m = /^[-+]?(0[xX][\da-fA-F]+|(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?|inf(inity)?|nan)/i.exec(t); if (!m || m[0].length !== t.length) errors.push(`${shown}: ${s}: invalid number`); return m ? (/inf/i.test(m[0]) ? (m[0][0] === '-' ? -Infinity : Infinity) : Number(m[0])) : 0; }
    const m = /^([-+]?)(0[xX][\da-fA-F]+|0[0-7]*(?![\d])|[1-9]\d*)/.exec(t);
    if (!m || m[0].length !== t.length) errors.push(`${shown}: ${s}: ${/^[-+]?0\d*[89]/.test(t) ? 'invalid octal number' : 'invalid number'}`);
    if (!m) { const d = /^[-+]?0[0-7]*/.exec(t); return d ? BigInt(`0o${d[0].replace(/^[-+]/, '') || 0}`) : 0n; }
    const v = /^0[0-7]+$/.test(m[2]) ? BigInt(`0o${m[2]}`) : BigInt(m[2]); return m[1] === '-' ? -v : v;
  };
  const pad = (s, flags, width) => { const n = [...s].length; const gap = width - n; if (gap <= 0) return s; return flags.includes('-') ? s + ' '.repeat(gap) : ' '.repeat(gap) + s; };
  const zero = (s, flags, width) => { if (!flags.includes('0') || flags.includes('-') || s.length >= width) return pad(s, flags, width); const m = /^([-+ ]?(?:0[xX])?)(.*)$/s.exec(s); return m[1] + '0'.repeat(width - s.length) + m[2]; };
  const signed = (neg, s, flags) => (neg ? `-${s}` : flags.includes('+') ? `+${s}` : flags.includes(' ') ? ` ${s}` : s);
  do {
    const before = i;
    for (let p = 0; p < fmt.length && !stop;) {
      const c = fmt[p];
      if (c === '\\') { const m = /^\\(?:[0-7]{1,3}|x[\da-fA-F]{1,2}|u[\da-fA-F]{1,4}|U[\da-fA-F]{1,8}|[\s\S])?/.exec(fmt.slice(p))[0]; if (m === '\\c') { stop = true; break; } out += m === "\\'" ? "\\'" : m === '\\"' ? '"' : unescapeC(m); p += m.length; continue; }
      if (c !== '%') { out += c; p++; continue; }
      const m = /^%([-+ #0']*)(\*|\d+)?(?:\.(\*|-?\d*))?(?:hh|h|ll|l|j|z|t|L)?([a-zA-Z%]|\([^)]*\)T)?/.exec(fmt.slice(p));
      p += m[0].length; let flags = m[1]; const conv = m[4];
      if (conv === '%') { out += '%'; continue; }
      let width = m[2] === '*' ? Number(number(next())) : Number(m[2] ?? 0); if (width < 0) { flags += '-'; width = -width; }
      const prec = m[3] === undefined ? undefined : m[3] === '*' ? Number(number(next())) : Number(m[3] || 0);
      if (!conv) { errors.push(`${shown}: \`${fmt.slice(p - m[0].length)}': missing format character`); return { text: rejoin(out), errors }; }
      if (conv.endsWith('T')) { const a = next(); const when = a === undefined || a === '-1' ? new Date() : a === '-2' ? new Date() : new Date(Number(a) * 1000); out += pad(strftime(conv.slice(1, -2) || '%X', when), flags, width); continue; }
      switch (conv) {
        case 's': { let s = next() ?? ''; if (prec !== undefined && prec >= 0) s = [...s].slice(0, prec).join(''); out += pad(s, flags, width); break; }
        case 'b': { let s = unescapeC(next() ?? '', { echo: 'b', onStop: () => { stop = true; } }); if (prec !== undefined) s = s.slice(0, prec); out += pad(s, flags, width); break; }
        case 'q': case 'Q': out += pad(quoteQ(next() ?? ''), flags, width); break;
        case 'c': out += pad((next() ?? '').slice(0, 1), flags, width); break;
        case 'd': case 'i': { const v = BigInt.asIntN(64, number(next())); let s = String(v < 0n ? -v : v); if (prec !== undefined) { s = s.padStart(prec, '0'); flags = flags.replace('0', ''); } out += zero(signed(v < 0n, s, flags), flags, width); break; }
        case 'u': case 'o': case 'x': case 'X': { const v = BigInt.asUintN(64, number(next())); let s = v.toString({ u: 10, o: 8, x: 16, X: 16 }[conv]); if (conv === 'X') s = s.toUpperCase(); if (prec !== undefined) { s = s.padStart(prec, '0'); flags = flags.replace('0', ''); } if (flags.includes('#') && v) s = (conv === 'o' ? '0' : `0${conv}`) + s; out += zero(s, flags, width); break; }
        case 'f': case 'F': case 'e': case 'E': case 'g': case 'G': case 'a': case 'A': {
          const v = number(next(), true); const neg = v < 0 || Object.is(v, -0); const a = Math.abs(v); let s;
          if (!Number.isFinite(a)) { s = Number.isNaN(a) ? 'nan' : 'inf'; flags = flags.replace('0', ''); } else if (/f/i.test(conv)) s = fixed(a, prec ?? 6); else if (/e/i.test(conv)) s = exp(a.toExponential(Math.min(prec ?? 6, 100)));
          else { const P = prec === undefined ? 6 : prec || 1; const x = a === 0 ? 0 : Number(a.toExponential(P - 1).split('e')[1]); s = x < -4 || x >= P ? exp(trim(a.toExponential(P - 1), flags)) : trim(a.toFixed(Math.max(0, P - 1 - x)), flags); }
          if (/[EGA]/.test(conv)) s = s.toUpperCase(); out += zero(signed(neg, s, flags), flags, width); break;
        }
        case 'n': next(); break;
        default: errors.push(`${shown}: \`${conv}': invalid format character`); return { text: rejoin(out), errors };
      }
    }
    if (i === before) break;
  } while (some && i < args.length && !stop);
  return { text: rejoin(out), errors };
}
const fixed = (n, d) => { const half = n * 10 ** d; if (d < 4 && half < 2 ** 50 && half % 1 === 0.5 && half / 10 ** d === n) { const f = Math.floor(half); return ((f % 2 ? f + 1 : f) / 10 ** d).toFixed(d); } if (n < 1e21) { try { return n.toFixed(Math.min(d, 100)); } catch { return String(n); } } return `${BigInt(n)}${d ? `.${'0'.repeat(d)}` : ''}`; };
const exp = (s) => s.replace(/e([-+])(\d)$/, 'e$10$2');
const trim = (s, flags) => { if (flags.includes('#')) return s; const [m, e] = s.split('e'); const t = m.includes('.') ? m.replace(/\.?0+$/, '') : m; return e === undefined ? t : `${t}e${e}`; };

export function echo(args, { always = false } = {}) {
  let escapes = always; let newline = true; let i = 0;
  for (; i < args.length && /^-[neE]+$/.test(args[i]); i++) for (const c of args[i].slice(1)) { if (c === 'n') newline = false; else escapes = c === 'e'; }
  let s = args.slice(i).join(' ');
  if (escapes) s = rejoin(unescapeC(s, { echo: true, onStop: () => { newline = false; } }));
  return encode(newline ? `${s}\n` : s);
}

/** Dates as date and printf '%(...)T' write them. */
export function strftime(f, d, { utc = process.env.TZ === 'UTC' } = {}) {
  const g = (k) => (utc ? d[`getUTC${k}`]() : d[`get${k}`]()); const p2 = (n) => String(n).padStart(2, '0');
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const off = utc ? 0 : -d.getTimezoneOffset(); const zone = `${off < 0 ? '-' : '+'}${p2(Math.floor(Math.abs(off) / 60))}${p2(Math.abs(off) % 60)}`;
  const yday = () => Math.round((Date.UTC(g('FullYear'), g('Month'), g('Date')) - Date.UTC(g('FullYear'), 0, 1)) / 864e5) + 1;
  const iso = () => { const t = new Date(Date.UTC(g('FullYear'), g('Month'), g('Date'))); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return [t.getUTCFullYear(), Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)]; };
  const name = () => { if (utc) return 'UTC'; const n = d.toLocaleTimeString('en-US', { timeZoneName: 'short' }).split(' ').pop(); return /^GMT[-+]/.test(n) ? zone.replace(/00$/, '') : n; };
  return f.replace(/%([-_0^#]?)(\d*)(:{0,2}[a-zA-Z%])/g, (all, flag, w, c) => {
    const one = { Y: () => String(g('FullYear')), m: () => p2(g('Month') + 1), d: () => p2(g('Date')), H: () => p2(g('Hours')), M: () => p2(g('Minutes')), S: () => p2(g('Seconds')), y: () => p2(g('FullYear') % 100), C: () => p2(Math.floor(g('FullYear') / 100)), e: () => String(g('Date')).padStart(2), j: () => String(yday()).padStart(3, '0'), I: () => p2(g('Hours') % 12 || 12), k: () => String(g('Hours')).padStart(2), l: () => String(g('Hours') % 12 || 12).padStart(2), p: () => (g('Hours') < 12 ? 'AM' : 'PM'), P: () => (g('Hours') < 12 ? 'am' : 'pm'), A: () => days[g('Day')], a: () => days[g('Day')].slice(0, 3), B: () => months[g('Month')], b: () => months[g('Month')].slice(0, 3), h: () => months[g('Month')].slice(0, 3), s: () => String(Math.floor(d / 1000)), N: () => String(d.getMilliseconds()).padStart(3, '0').padEnd(9, '0').slice(0, Number(w) || 9), n: () => '\n', t: () => '\t', '%': () => '%', u: () => String(g('Day') || 7), w: () => String(g('Day')), z: () => zone, ':z': () => `${zone.slice(0, 3)}:${zone.slice(3)}`, Z: name, F: () => strftime('%Y-%m-%d', d, { utc }), T: () => strftime('%H:%M:%S', d, { utc }), X: () => strftime('%H:%M:%S', d, { utc }), R: () => strftime('%H:%M', d, { utc }), D: () => strftime('%m/%d/%y', d, { utc }), x: () => strftime('%m/%d/%y', d, { utc }), c: () => strftime('%a %b %e %H:%M:%S %Y', d, { utc }), r: () => strftime('%I:%M:%S %p', d, { utc }), G: () => String(iso()[0]), g: () => p2(iso()[0] % 100), V: () => p2(iso()[1]), U: () => p2(Math.floor((yday() + 6 - g('Day')) / 7)), W: () => p2(Math.floor((yday() + 6 - ((g('Day') + 6) % 7)) / 7)), q: () => String(Math.floor(g('Month') / 3) + 1) }[c];
    if (!one) return all;
    let s = one();
    if (flag === '-') s = s.replace(/^[0 ]+(?=.)/, ''); else if (flag === '_') s = s.replace(/^0+(?=.)/, (z) => ' '.repeat(z.length)); else if (flag === '^') s = s.toUpperCase(); else if (flag === '0') s = s.replace(/^ +/, (z) => '0'.repeat(z.length));
    return s;
  });
}
