// Bytes and text. Built from canon/packs/shell-commands.md (bash).
// A shell variable can hold any bytes. Text is UTF-8; a byte that isn't is kept as U+DC00 + the byte, so it comes out as it went in.

/** @param {Uint8Array} b @returns {string} */
export function decode(b) {
  const buf = Buffer.isBuffer(b) ? b : Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  const s = buf.toString('utf8');
  if (!s.includes('\ufffd')) return s;
  let out = '';
  for (let i = 0; i < buf.length;) {
    const c = buf[i];
    const n = c < 0x80 ? 1 : c >= 0xc2 && c < 0xe0 ? 2 : c >= 0xe0 && c < 0xf0 ? 3 : c >= 0xf0 && c < 0xf5 ? 4 : 0;
    const t = n ? buf.toString('utf8', i, i + n) : '';
    if (n && i + n <= buf.length && (!t.includes('\ufffd') || (n === 3 && c === 0xef && buf[i + 1] === 0xbf && buf[i + 2] === 0xbd))) { out += t; i += n; } else { out += String.fromCharCode(0xdc00 + c); i++; }
  }
  return out;
}
/** @param {string} s @returns {Buffer} */
export function encode(s) {
  if (!/[\udc80-\udcff]/.test(s)) return Buffer.from(s, 'utf8');
  const parts = []; let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00) { i++; continue; }
    if (c >= 0xdc80 && c <= 0xdcff) { if (i > from) parts.push(Buffer.from(s.slice(from, i), 'utf8')); parts.push(Buffer.from([c - 0xdc00])); from = i + 1; }
  }
  parts.push(Buffer.from(s.slice(from), 'utf8'));
  return Buffer.concat(parts);
}
/** The shell's way of writing a string so that it can be read back, as in printf %q and ${x@Q}. */
export function quoteQ(s) {
  if (s === '') return "''";
  if (/[\x00-\x1f\x7f\udc80-\udcff]/.test(s)) return ansiQuote(s);
  return s.replace(/[^A-Za-z0-9_@%+=:,./\u0080-\uffff-]/g, '\\$&').replace(/(^|[:=])~/g, '$1\\~').replace(/,/g, '\\,');
}
export function ansiQuote(s) {
  const names = { '\x07': '\\a', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r', '\x1b': '\\E', "'": "\\'", '\\': '\\\\' };
  return `$'${s.replace(/[\x00-\x1f\x7f'\\\udc80-\udcff]/g, (c) => names[c] ?? `\\${(c.charCodeAt(0) & 255).toString(8).padStart(3, '0')}`)}'`;
}
/** 'quoted' as ${x@Q}, set and export -p write it. */
export const quoteSingle = (s) => (/[\x00-\x1f\x7f\udc80-\udcff]/.test(s) ? ansiQuote(s) : `'${s.replace(/'/g, "'\\''")}'`);
/** "quoted" as declare -p writes it. */
export const quoteDouble = (s) => (/[\x00-\x1f\x7f\udc80-\udcff]/.test(s) ? ansiQuote(s) : `"${s.replace(/[$`"\\]/g, '\\$&')}"`);
