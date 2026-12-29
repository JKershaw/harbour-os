// The differences between two texts, line by line, chosen exactly as git chooses them (its xdiff, with the indent heuristic).
// Built from canon/harbour-os/commands.md (git): programs read this output, so another equally short diff won't do.

/** Lines with their ends. */
export const lines = (s) => { const l = s.split('\n'); const last = l.pop(); const r = l.map((x) => `${x}\n`); if (last !== '') r.push(last); return r; };
const root = (n) => { let i = 1; for (; n > 0; n = Math.floor(n / 4)) i <<= 1; return i; };

/** @returns {[Uint8Array, Uint8Array]} which lines of a and of b changed */
export function changes(a, b, key = (x) => x) {
  const ids = new Map(); const id = (l) => { const k = key(l); let n = ids.get(k); if (n === undefined) { n = ids.size; ids.set(k, n); } return n; };
  const A = Int32Array.from(a, id); const B = Int32Array.from(b, id); const n = A.length; const m = B.length; const ca = new Uint8Array(n + 2); const cb = new Uint8Array(m + 2);
  let s = 0; while (s < n && s < m && A[s] === B[s]) s++; let e = 0; while (e < n - s && e < m - s && A[n - 1 - e] === B[m - 1 - e]) e++;
  const count = (X, from, to) => { const c = new Int32Array(ids.size); for (let i = from; i < to; i++) c[X[i]]++; return c; }; const inA = count(A, 0, n); const inB = count(B, 0, m);
  const keep = (X, other, from, to, chg) => {
    const lim = Math.min(root(X.length), 1024); const dis = new Uint8Array(X.length); for (let i = from; i < to; i++) { const c = other[X[i]]; dis[i] = c === 0 ? 0 : c >= lim ? 2 : 1; }
    const noisy = (i) => { const lo = Math.max(from, i - 100); const hi = Math.min(to - 1, i + 100); let d = 0; let p = 1; for (let r = i - 1; r >= lo; r--) { if (!dis[r]) d++; else if (dis[r] === 2) p++; else break; } if (!d) return false; let d1 = 0; let p1 = 1; for (let r = i + 1; r <= hi; r++) { if (!dis[r]) d1++; else if (dis[r] === 2) p1++; else break; } if (!d1) return false; d += d1; p += p1; return p * 4 < p + d; };
    const at = []; for (let i = from; i < to; i++) { if (dis[i] === 1 || (dis[i] === 2 && !noisy(i))) at.push(i); else chg[i] = 1; } return at;
  };
  const ia = keep(A, inB, s, n - e, ca); const ib = keep(B, inA, s, m - e, cb); const X = Int32Array.from(ia, (i) => A[i]); const Y = Int32Array.from(ib, (i) => B[i]);
  const diags = X.length + Y.length + 3; const F = new Int32Array(2 * diags + 2); const K = new Int32Array(2 * diags + 2); const O = Y.length + 1; const most = Math.max(256, root(diags)); const BIG = 0x7fffffff;
  const split = (o1, l1, o2, l2, min) => {
    const dmin = o1 - l2; const dmax = l1 - o2; const fmid = o1 - o2; const bmid = l1 - l2; const odd = (fmid - bmid) & 1; let fmin = fmid; let fmax = fmid; let bmin = bmid; let bmax = bmid; F[O + fmid] = o1; K[O + bmid] = l1;
    for (let ec = 1; ; ec++) {
      let snake = false;
      if (fmin > dmin) F[O + --fmin - 1] = -1; else ++fmin; if (fmax < dmax) F[O + ++fmax + 1] = -1; else --fmax;
      for (let d = fmax; d >= fmin; d -= 2) { let i = F[O + d - 1] >= F[O + d + 1] ? F[O + d - 1] + 1 : F[O + d + 1]; const p = i; let j = i - d; while (i < l1 && j < l2 && X[i] === Y[j]) { i++; j++; } if (i - p > 20) snake = true; F[O + d] = i; if (odd && bmin <= d && d <= bmax && K[O + d] <= i) return [i, j, true, true]; }
      if (bmin > dmin) K[O + --bmin - 1] = BIG; else ++bmin; if (bmax < dmax) K[O + ++bmax + 1] = BIG; else --bmax;
      for (let d = bmax; d >= bmin; d -= 2) { let i = K[O + d - 1] < K[O + d + 1] ? K[O + d - 1] : K[O + d + 1] - 1; const p = i; let j = i - d; while (i > o1 && j > o2 && X[i - 1] === Y[j - 1]) { i--; j--; } if (p - i > 20) snake = true; K[O + d] = i; if (!odd && fmin <= d && d <= fmax && i <= F[O + d]) return [i, j, true, true]; }
      if (min) continue;
      if (snake && ec > 256) {
        let best = 0; let r = null; for (let d = fmax; d >= fmin; d -= 2) { const dd = Math.abs(d - fmid); const i = F[O + d]; const j = i - d; const v = i - o1 + (j - o2) - dd; if (v > 4 * ec && v > best && o1 + 20 <= i && i < l1 && o2 + 20 <= j && j < l2) for (let k = 1; X[i - k] === Y[j - k]; k++) if (k === 20) { best = v; r = [i, j, true, false]; break; } } if (best > 0) return r;
        for (let d = bmax; d >= bmin; d -= 2) { const dd = Math.abs(d - bmid); const i = K[O + d]; const j = i - d; const v = l1 - i + (l2 - j) - dd; if (v > 4 * ec && v > best && o1 < i && i <= l1 - 20 && o2 < j && j <= l2 - 20) for (let k = 0; X[i + k] === Y[j + k]; k++) if (k === 19) { best = v; r = [i, j, false, true]; break; } } if (best > 0) return r;
      }
      if (ec >= most) {
        let fb = -1; let f1 = -1; for (let d = fmax; d >= fmin; d -= 2) { let i = Math.min(F[O + d], l1); let j = i - d; if (l2 < j) { i = l2 + d; j = l2; } if (fb < i + j) { fb = i + j; f1 = i; } }
        let bb = BIG; let b1 = BIG; for (let d = bmax; d >= bmin; d -= 2) { let i = Math.max(o1, K[O + d]); let j = i - d; if (j < o2) { i = o2 + d; j = o2; } if (i + j < bb) { bb = i + j; b1 = i; } }
        return l1 + l2 - bb < fb - (o1 + o2) ? [f1, fb - f1, true, false] : [b1, bb - b1, false, true];
      }
    }
  };
  const go = (o1, l1, o2, l2, min) => { while (o1 < l1 && o2 < l2 && X[o1] === Y[o2]) { o1++; o2++; } while (o1 < l1 && o2 < l2 && X[l1 - 1] === Y[l2 - 1]) { l1--; l2--; } if (o1 === l1) { for (; o2 < l2; o2++) cb[ib[o2]] = 1; } else if (o2 === l2) { for (; o1 < l1; o1++) ca[ia[o1]] = 1; } else { const [i, j, lo, hi] = split(o1, l1, o2, l2, min); go(o1, i, o2, j, lo); go(i, l1, j, l2, hi); } };
  go(0, X.length, 0, Y.length, false); compact(a, A, ca, cb); compact(b, B, cb, ca); return [ca, cb];
}
function compact(text, X, chg, other) {
  const n = X.length; const c = (i) => i >= 0 && chg[i]; const oc = (i) => i >= 0 && other[i]; const g = { s: 0, e: 0 }; const o = { s: 0, e: 0 }; while (c(g.e)) g.e++; while (oc(o.e)) o.e++; const on = other.length - 2;
  const next = (x, f, len) => { if (x.e === len) return false; x.s = x.e + 1; x.e = x.s; while (f(x.e)) x.e++; return true; }; const prev = (x, f) => { if (x.s === 0) return false; x.e = x.s - 1; x.s = x.e; while (f(x.s - 1)) x.s--; return true; };
  const up = () => { if (g.s > 0 && X[g.s - 1] === X[g.e - 1]) { chg[--g.s] = 1; chg[--g.e] = 0; while (c(g.s - 1)) g.s--; return true; } return false; }; const down = () => { if (g.e < n && X[g.s] === X[g.e]) { chg[g.s++] = 0; chg[g.e++] = 1; while (c(g.e)) g.e++; return true; } return false; };
  const indent = (i) => { let k = 0; for (const x of text[i]) { if (x === ' ') k++; else if (x === '\t') k += 8 - (k % 8); else if (!/\s/.test(x)) return k; if (k >= 200) return 200; } return -1; };
  const add = (at, r) => {
    const ind = at >= n ? -1 : indent(at); let pb = 0; let pi = -1; for (let i = at - 1; i >= 0; i--) { pi = indent(i); if (pi !== -1) break; if (++pb === 20) { pi = 0; break; } } let qb = 0; let qi = -1; for (let i = at + 1; i < n; i++) { qi = indent(i); if (qi !== -1) break; if (++qb === 20) { qi = 0; break; } }
    if (pi === -1 && pb === 0) r.p += 1; if (at >= n) r.p += 21; const post = ind === -1 ? 1 + qb : 0; const total = pb + post; r.p += -30 * total + 6 * post; const i = ind !== -1 ? ind : qi; const any = total !== 0; r.i += i; if (i === -1 || pi === -1 || i === pi) return; if (i > pi) r.p += any ? 10 : -4; else if (qi !== -1 && qi > i) r.p += any ? 17 : 24; else r.p += any ? 17 : 23;
  };
  for (;;) {
    if (g.e !== g.s) {
      let size; let early; let match; do { size = g.e - g.s; match = -1; while (up()) prev(o, oc); early = g.e; if (o.e > o.s) match = g.e; while (down()) { next(o, oc, on); if (o.e > o.s) match = g.e; } } while (size !== g.e - g.s);
      if (g.e === early) { /* it can't move */ } else if (match !== -1) { while (o.e === o.s) { up(); prev(o, oc); } } else { let best = -1; let bs = null; for (let shift = Math.max(early, g.e - size - 1, g.e - 100); shift <= g.e; shift++) { const r = { i: 0, p: 0 }; add(shift, r); add(shift - size, r); if (best === -1 || 60 * Math.sign(r.i - bs.i) + r.p - bs.p <= 0) { best = shift; bs = r; } } while (g.e > best) { up(); prev(o, oc); } }
    }
    if (!next(g, c, n)) break; next(o, oc, on);
  }
}
/** @returns {{a: number, an: number, b: number, bn: number}[]} runs of changed lines */
export function runs(a, b, key) { const [ca, cb] = changes(a, b, key); const out = []; let i = 0; let j = 0; while (i < a.length || j < b.length) { if (ca[i] || cb[j]) { const r = { a: i, b: j }; while (i < a.length && ca[i]) i++; while (j < b.length && cb[j]) j++; r.an = i - r.a; r.bn = j - r.b; out.push(r); } else { i++; j++; } } return out; }
/** The @@ parts of a patch. @param {(kind: string, line: string) => string} paint */
export function hunks(a, b, { context = 3, key, paint = (k, l) => l } = {}) {
  const list = runs(a, b, key); let out = ''; let func = '';
  const line = (k, l) => { const e = l.endsWith('\n'); return `${paint(k, k + (e ? l.slice(0, -1) : l))}\n${e ? '' : '\\ No newline at end of file\n'}`; }; let looked = 0;
  for (let i = 0; i < list.length;) {
    let j = i; while (j + 1 < list.length && list[j + 1].a - (list[j].a + list[j].an) <= 2 * context) j++; const f = list[i]; const l = list[j]; const s1 = Math.max(0, f.a - context); const s2 = Math.max(0, f.b - context); const tail = Math.min(context, a.length - l.a - l.an); const e1 = l.a + l.an + tail; const e2 = l.b + l.bn + tail;
    for (let k = s1 - 1; k >= looked; k--) if (/^[A-Za-z_$]/.test(a[k])) { func = Buffer.from(a[k].replace(/\s+$/, '')).subarray(0, 80).toString().replace(/\ufffd+$/, ''); break; } looked = Math.max(looked, s1);
    const r = (s, n) => `${n ? s + 1 : s}${n === 1 ? '' : `,${n}`}`; out += `${paint('@', `@@ -${r(s1, e1 - s1)} +${r(s2, e2 - s2)} @@`)}${func ? ` ${func}` : ''}\n`; let p = s1; for (let k = i; k <= j; k++) { const c = list[k]; while (p < c.a) out += line(' ', a[p++]); for (let x = 0; x < c.an; x++) out += line('-', a[p++]); for (let x = 0; x < c.bn; x++) out += line('+', b[c.b + x]); } while (p < e1) out += line(' ', a[p++]); i = j + 1;
  }
  return out;
}
/** Joins two changes to the same text. @returns {{text: string, conflicts: number}} */
export function merge3(base, ours, theirs, names) {
  const O = lines(base); const A = lines(ours); const B = lines(theirs); const x = runs(O, A); const y = runs(O, B); const out = []; let conflicts = 0; let i = 0; let j = 0; let o = 0; let da = 0; let db = 0;
  while (i < x.length || j < y.length) {
    const n = Math.min(x[i]?.a ?? Infinity, y[j]?.a ?? Infinity); while (o < n) out.push(O[o++]); let end = n; const i0 = i; const j0 = j; for (let grew = true; grew;) { grew = false; while (i < x.length && (x[i].a < end || (x[i].a === end && (i === i0 && x[i].a === n || j > j0 || i > i0)))) { end = Math.max(end, x[i].a + x[i].an); i++; grew = true; } while (j < y.length && (y[j].a < end || (y[j].a === end && (j === j0 && y[j].a === n || i > i0 || j > j0)))) { end = Math.max(end, y[j].a + y[j].an); j++; grew = true; } }
    const sum = (l, f, t) => l.slice(f, t).reduce((s, r) => s + r.bn - r.an, 0); const a = A.slice(n + da, end + da + sum(x, i0, i)); const b = B.slice(n + db, end + db + sum(y, j0, j)); da += sum(x, i0, i); db += sum(y, j0, j); o = end;
    if (i === i0) out.push(...b); else if (j === j0 || a.join('') === b.join('')) out.push(...a); else {
      // Only what really differs between the two sides is a conflict; near ones become one
      const parts = runs(a, b); const joined = []; for (const r of parts) { const l = joined.at(-1); if (l && r.a - (l.a + l.an) <= 3) { l.an = r.a + r.an - l.a; l.bn = r.b + r.bn - l.b; } else joined.push({ ...r }); }
      let p = 0; const nl = (l) => l.map((s) => (s.endsWith('\n') ? s : `${s}\n`)); for (const r of joined) { while (p < r.a) out.push(a[p++]); conflicts++; out.push(`<<<<<<< ${names[0]}\n`, ...nl(a.slice(r.a, r.a + r.an)), '=======\n', ...nl(b.slice(r.b, r.b + r.bn)), `>>>>>>> ${names[1]}\n`); p = r.a + r.an; } while (p < a.length) out.push(a[p++]);
    }
  }
  while (o < O.length) out.push(O[o++]); return { text: out.join(''), conflicts };
}
/** How much of one file is in another, from 0 to 60000, counted as git counts it to find renames. */
export function likeness(a, b) {
  const spans = (buf) => { const m = new Map(); let x = 0; let y = 0; let n = 0; const bin = buf.subarray(0, 8000).includes(0); for (let i = 0; i < buf.length; i++) { const c = buf[i]; if (!bin && c === 13 && buf[i + 1] === 10) continue; const o = x; x = ((x << 7) ^ (y >>> 25)) >>> 0; y = ((y << 7) ^ (o >>> 25)) >>> 0; x = (x + c) >>> 0; if (++n < 64 && c !== 10) continue; const h = ((x + Math.imul(y, 0x61)) >>> 0) % 107927; m.set(h, (m.get(h) ?? 0) + n); n = 0; x = 0; y = 0; } if (n) { const h = ((x + Math.imul(y, 0x61)) >>> 0) % 107927; m.set(h, (m.get(h) ?? 0) + n); } return m; };
  const max = Math.max(a.length, b.length); if (!max) return 0; if (Math.min(a.length, b.length) * 60000 < max * 30000 - 0 && (max - Math.min(a.length, b.length)) * 60000 > max * 30000) return 0; const x = spans(a); const y = spans(b); let same = 0; for (const [h, n] of x) same += Math.min(n, y.get(h) ?? 0); return Math.floor((same * 60000) / max);
}
