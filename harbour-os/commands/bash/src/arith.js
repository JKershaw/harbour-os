// Arithmetic as in $(( )): 64-bit whole numbers. Built from canon/packs/shell-commands.md (bash).
export class ArithError extends Error {}
const wrap = (n) => BigInt.asIntN(64, n);
const TOKEN = /\s*(?:(0[xX][0-9a-fA-F]+|\d+#[0-9A-Za-z@_]+|\d[0-9A-Za-z]*)|([A-Za-z_]\w*)|(\*\*|<<=|>>=|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[-+*/%&^|]=|[-+*/%<>=!~&^|?:,()[\]]))/y;
const cache = new Map();

function number(t, all) {
  let base = 10; let digits = t;
  const m = /^(\d+)#(.*)$/.exec(t);
  if (m) { base = Number(m[1]); digits = m[2]; if (base < 2 || base > 64) throw new ArithError(`${all}: invalid arithmetic base (error token is "${t}")`); } else if (/^0[xX]/.test(t)) { base = 16; digits = t.slice(2); } else if (/^0./.test(t)) { base = 8; digits = t.slice(1); }
  let n = 0n;
  for (const c of digits) {
    const v = c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : c >= 'a' && c <= 'z' ? c.charCodeAt(0) - 87 : c >= 'A' && c <= 'Z' ? c.charCodeAt(0) - (base <= 36 ? 55 : 29) : c === '@' ? 62 : 63;
    if (v >= base) throw new ArithError(`${t}: value too great for base (error token is "${t}")`);
    n = n * BigInt(base) + BigInt(v);
  }
  return wrap(n);
}

/** Text to a tree. */
function parse(text) {
  const toks = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    if (!text.slice(at).trim()) break;
    const m = TOKEN.exec(text);
    if (!m) throw new ArithError(`${text.trimStart()}: syntax error: operand expected (error token is "${text.slice(at).trimStart()}")`);
    toks.push({ n: m[1], id: m[2], op: m[3], at: m.index + m[0].length - (m[1] ?? m[2] ?? m[3]).length, end: TOKEN.lastIndex });
  }
  let i = 0;
  const shown = text.trimStart();
  const rest = () => text.slice(toks[i]?.at ?? text.length);
  const operand = () => { throw new ArithError(`${shown}: syntax error: operand expected (error token is "${rest() || (toks[i - 1] ? text.slice(toks[i - 1].at) : '')}")`); };
  const is = (o) => toks[i]?.op === o;
  const need = (o) => { if (!is(o)) throw new ArithError(o === ')' ? `${shown}: missing \`)' (error token is "${rest() || text.slice(toks[i - 1]?.at ?? 0)}")` : o === ':' ? `${shown}: \`:' expected for conditional expression (error token is "${rest() || text.slice(toks[i - 1]?.at ?? 0)}")` : `${shown}: syntax error (error token is "${rest()}")`); i++; };
  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const comma = () => { let l = assign(); while (is(',')) { i++; l = { o: ',', l, r: assign() }; } return l; };
  const assign = () => {
    const at = i; const l = ternary(); const o = toks[i]?.op;
    if (o && /^(=|[-+*/%&^|]=|<<=|>>=)$/.test(o)) {
      if (l.v === undefined || l.pre || i === at) throw new ArithError(`${shown}: attempted assignment to non-variable (error token is "${rest()}")`);
      i++; return { o: 'set', to: l, op: o.slice(0, -1), r: assign() };
    }
    return l;
  };
  const ternary = () => { const c = level(0); if (!is('?')) return c; i++; const a = comma(); need(':'); return { o: '?', c, a, b: assign() }; };
  const level = (n) => {
    if (n === LEVELS.length) return power();
    let l = level(n + 1);
    while (toks[i]?.op && LEVELS[n].includes(toks[i].op)) { const o = toks[i].op; i++; const from = toks[i]?.at ?? text.length; l = { o, l, r: level(n + 1), at: text.slice(from) }; }
    return l;
  };
  const power = () => { const l = unary(); if (!is('**')) return l; i++; return { o: '**', l, r: power(), at: rest() }; };
  const unary = () => {
    const o = toks[i]?.op;
    if (o === '+' || o === '-' || o === '!' || o === '~') { i++; return { o: `u${o}`, l: unary() }; }
    if (o === '++' || o === '--') {
      if (toks[i + 1]?.id) { i++; const l = primary(); return { o: 'pre', to: l, d: o === '++' ? 1n : -1n, pre: 1 }; }
      i++; const l = unary(); return o === '--' ? { o: 'u-', l: { o: 'u-', l } } : l;
    }
    return primary();
  };
  const primary = () => {
    const t = toks[i];
    if (!t) return operand();
    if (t.n !== undefined) { i++; return { n: number(t.n, shown) }; }
    if (t.id !== undefined) {
      i++; const v = { v: t.id };
      if (is('[')) { let d = 1; const from = toks[i].end; i++; while (toks[i] && d) { if (is('[')) d++; else if (is(']')) d--; i++; } if (d) throw new ArithError(`${shown}: bad array subscript`); v.sub = text.slice(from, toks[i - 1].at); }
      if (is('++') || is('--')) { const d = is('++') ? 1n : -1n; i++; return { o: 'post', to: v, d }; }
      return v;
    }
    if (t.op === '(') { i++; const e = comma(); need(')'); return e; }
    return operand();
  };
  if (!toks.length) return { n: 0n };
  const tree = comma();
  if (i < toks.length) throw new ArithError(`${shown}: ${toks[i].op === ')' || toks[i].op === undefined ? 'syntax error in expression' : 'syntax error: invalid arithmetic operator'} (error token is "${rest()}")`);
  return tree;
}

/**
 * @param {string} text
 * @param {{get: (name: string, sub?: string) => string, set: (name: string, sub: string|undefined, value: string) => void}} vars
 * @returns {bigint}
 */
export function evaluate(text, vars, depth = 0) {
  if (/^\s*-?\d{1,15}\s*$/.test(text) && !/^\s*-?0\d/.test(text)) return BigInt(text.trim());
  if (depth > 60) throw new ArithError(`${text}: expression recursion level exceeded (error token is "${text}")`);
  let tree = cache.get(text);
  if (!tree) { tree = parse(text); if (cache.size > 1000) cache.clear(); cache.set(text, tree); }
  const read = (v) => { const s = vars.get(v.v, v.sub); return s === undefined || s === '' ? 0n : evaluate(s, vars, depth + 1); };
  const op = (o, a, b, at) => {
    switch (o) {
      case '+': return wrap(a + b); case '-': return wrap(a - b); case '*': return wrap(a * b);
      case '/': case '%': if (b === 0n) throw new ArithError(`${text.trimStart()}: division by 0 (error token is "${at ?? ''}")`); return wrap(o === '/' ? a / b : a % b);
      case '<<': return wrap(a << (b & 63n)); case '>>': return a >> (b & 63n);
      case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
      case '<': return a < b ? 1n : 0n; case '>': return a > b ? 1n : 0n; case '<=': return a <= b ? 1n : 0n; case '>=': return a >= b ? 1n : 0n;
      case '==': return a === b ? 1n : 0n; case '!=': return a !== b ? 1n : 0n;
      case '**': { if (b < 0n) throw new ArithError(`${text.trimStart()}: exponent less than 0 (error token is "${at ?? ''}")`); let r = 1n; let x = a; for (let e = b; e > 0n; e >>= 1n) { if (e & 1n) r = wrap(r * x); x = wrap(x * x); } return r; }
      default: throw new ArithError(`${text}: syntax error`);
    }
  };
  const go = (t) => {
    if (t.n !== undefined) return t.n;
    if (t.v !== undefined) return read(t);
    switch (t.o) {
      case ',': go(t.l); return go(t.r);
      case '?': return go(t.c) ? go(t.a) : go(t.b);
      case '&&': return go(t.l) && go(t.r) ? 1n : 0n;
      case '||': return go(t.l) || go(t.r) ? 1n : 0n;
      case 'u-': return wrap(-go(t.l)); case 'u+': return go(t.l); case 'u!': return go(t.l) ? 0n : 1n; case 'u~': return ~go(t.l);
      case 'set': { const r = go(t.r); const v = t.op ? op(t.op, read(t.to), r, '') : r; vars.set(t.to.v, t.to.sub, String(v)); return v; }
      case 'pre': { const v = wrap(read(t.to) + t.d); vars.set(t.to.v, t.to.sub, String(v)); return v; }
      case 'post': { const v = read(t.to); vars.set(t.to.v, t.to.sub, String(wrap(v + t.d))); return v; }
      default: return op(t.o, go(t.l), go(t.r), t.at);
    }
  };
  return go(tree);
}
