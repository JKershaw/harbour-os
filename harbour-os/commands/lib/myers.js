// Page: harbour-os/commands.md. Which lines differ, found the way GNU diff finds them.

/** a and b are arrays of numbers, one for each line. Returns two arrays of flags: removed and added. */
export function compare(a, b) {
  // As the original: a line the other file hasn't got is changed, whatever else happens, and is
  // left out of the search. So, in the middle of such lines, is one the other file has many of.
  const changed = [new Uint8Array(a.length), new Uint8Array(b.length)];
  const kept = [a, b].map((lines, f) => {
    const counts = new Map();
    for (const id of f ? a : b) counts.set(id, (counts.get(id) ?? 0) + 1);
    let many = 5;
    for (let t = lines.length / 64; (t >>= 2) > 0; ) many *= 2;
    const mark = lines.map((id) => { const n = counts.get(id) ?? 0; return n === 0 ? 1 : n > many ? 2 : 0; });
    provisional(mark);
    const index = [];
    mark.forEach((m, i) => (m ? (changed[f][i] = 1) : index.push(i)));
    return index;
  });
  const [ka, kb] = kept;
  const found = search(ka.map((i) => a[i]), kb.map((i) => b[i]));
  found.forEach((flags, f) => flags.forEach((v, i) => { if (v) changed[f][kept[f][i]] = 1; }));
  shift(a, changed[0], changed[1]);
  shift(b, changed[1], changed[0]);
  return changed;
}

/** Keeps a "many of these" line (2) left out only where it sits among lines that are surely out. */
function provisional(d) {
  const end = d.length;
  for (let i = 0; i < end; i++) {
    if (d[i] === 2) { d[i] = 0; continue; }
    if (!d[i]) continue;
    let j, n = 0;
    for (j = i; j < end && d[j]; j++) if (d[j] === 2) n++;
    while (j > i && d[j - 1] === 2) { d[--j] = 0; n--; }
    const length = j - i;
    if (n * 4 > length) {
      while (j > i) if (d[--j] === 2) d[j] = 0;
    } else {
      let minimum = 1;
      for (let t = length >> 2; (t >>= 2) > 0; ) minimum <<= 1;
      minimum++;
      for (let k = 0, run = 0; k < length; k++) {
        if (d[i + k] !== 2) run = 0;
        else if (minimum === ++run) k -= run;
        else if (minimum < run) d[i + k] = 0;
      }
      for (const [at, step] of [[i, 1], [i + length - 1, -1]]) {
        for (let k = 0, run = 0; k < length; k++) {
          const v = d[at + k * step];
          if (k >= 8 && v === 1) break;
          if (v === 2) { run = 0; d[at + k * step] = 0; }
          else if (v === 0) run = 0;
          else run++;
          if (run === 3) break;
        }
      }
    }
    i += length - 1;
  }
}

function search(a, b) {
  const changed = [new Uint8Array(a.length), new Uint8Array(b.length)];
  const size = a.length + b.length + 3;
  const fwd = new Int32Array(2 * size), bwd = new Int32Array(2 * size);
  const zero = b.length + 1;
  // Very different files are split where the search has got to, rather than taking minutes.
  const tooFar = Math.max(4096, Math.ceil(Math.sqrt(size)) * 4);

  function middle(xoff, xlim, yoff, ylim) {
    const dmin = xoff - ylim, dmax = xlim - yoff, fmid = xoff - yoff, bmid = xlim - ylim;
    let fmin = fmid, fmax = fmid, bmin = bmid, bmax = bmid;
    const odd = (fmid - bmid) & 1;
    fwd[zero + fmid] = xoff; bwd[zero + bmid] = xlim;
    for (let cost = 1; ; cost++) {
      fmin > dmin ? (fwd[zero + --fmin - 1] = -1) : ++fmin;
      fmax < dmax ? (fwd[zero + ++fmax + 1] = -1) : --fmax;
      for (let d = fmax; d >= fmin; d -= 2) {
        const lo = fwd[zero + d - 1], hi = fwd[zero + d + 1];
        let x = lo < hi ? hi : lo + 1, y = x - d;
        while (x < xlim && y < ylim && a[x] === b[y]) { x++; y++; }
        fwd[zero + d] = x;
        if (odd && bmin <= d && d <= bmax && bwd[zero + d] <= x) return [x, y];
      }
      bmin > dmin ? (bwd[zero + --bmin - 1] = 0x7fffffff) : ++bmin;
      bmax < dmax ? (bwd[zero + ++bmax + 1] = 0x7fffffff) : --bmax;
      for (let d = bmax; d >= bmin; d -= 2) {
        const lo = bwd[zero + d - 1], hi = bwd[zero + d + 1];
        let x = lo < hi ? lo : hi - 1, y = x - d;
        while (xoff < x && yoff < y && a[x - 1] === b[y - 1]) { x--; y--; }
        bwd[zero + d] = x;
        if (!odd && fmin <= d && d <= fmax && x <= fwd[zero + d]) return [x, y];
      }
      if (cost >= tooFar) {
        let best = -1, at;
        for (let d = fmax; d >= fmin; d -= 2) {
          const x = Math.min(fwd[zero + d], xlim), y = x - d;
          if (y <= ylim && x + y > best) { best = x + y; at = [x, y]; }
        }
        return at;
      }
    }
  }
  const todo = [[0, a.length, 0, b.length]];
  while (todo.length) {
    let [xoff, xlim, yoff, ylim] = todo.pop();
    while (xoff < xlim && yoff < ylim && a[xoff] === b[yoff]) { xoff++; yoff++; }
    while (xoff < xlim && yoff < ylim && a[xlim - 1] === b[ylim - 1]) { xlim--; ylim--; }
    if (xoff === xlim) while (yoff < ylim) changed[1][yoff++] = 1;
    else if (yoff === ylim) while (xoff < xlim) changed[0][xoff++] = 1;
    else {
      const [x, y] = middle(xoff, xlim, yoff, ylim);
      todo.push([xoff, x, yoff, y], [x, xlim, y, ylim]);
    }
  }
  return changed;
}

/** Slides runs of changed lines to where GNU diff puts them: merged, and as far down as they go. */
function shift(lines, changed, other) {
  const end = lines.length;
  const at = (flags, i) => (i >= 0 && i < flags.length ? flags[i] : 0);
  let i = 0, j = 0;
  for (;;) {
    while (i < end && !changed[i]) { while (at(other, j++)); i++; }
    if (i === end) break;
    let start = i;
    while (at(changed, ++i));
    while (at(other, j)) j++;
    let run, matching;
    do {
      run = i - start;
      while (start && lines[start - 1] === lines[i - 1]) {
        changed[--start] = 1; changed[--i] = 0;
        while (at(changed, start - 1)) start--;
        while (at(other, --j));
      }
      matching = at(other, j - 1) ? i : end;
      while (i !== end && lines[start] === lines[i]) {
        changed[start++] = 0; changed[i++] = 1;
        while (at(changed, i)) i++;
        while (at(other, ++j)) matching = i;
      }
    } while (run !== i - start);
    while (matching < i) {
      changed[--start] = 1; changed[--i] = 0;
      while (at(other, --j));
    }
  }
}
