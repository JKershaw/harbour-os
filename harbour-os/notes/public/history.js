// Notes: Undo and Redo. The page changes the note itself (ticks, Enter, paste, List, …), and a browser's own Undo
// doesn't know those changes, so the page keeps its own: each step is the whole note as text, with the caret.
'use strict';
(function (root) {
  function createHistory({ limit = 200, join = 1000, now = () => Date.now() } = {}) {
    const back = [], ahead = [];
    let typedAt = null; // A run of typing is one step, as long as no letter is more than `join` ms after the last.
    return {
      /** Called with the note as it is before a change. */
      before(state, kind) {
        const t = now();
        const typing = kind === 'type';
        if (typing && typedAt !== null && t - typedAt < join) { typedAt = t; return; }
        typedAt = typing ? t : null;
        if (!back.length || back[back.length - 1].text !== state.text) back.push(state);
        if (back.length > limit) back.shift();
        ahead.length = 0;
      },
      /** The state to go back to, or null. `current` is the note as it is now. */
      undo(current) {
        typedAt = null;
        while (back.length) {
          const was = back.pop();
          if (was.text !== current.text) { ahead.push(current); return was; }
        }
        return null;
      },
      redo(current) {
        typedAt = null;
        while (ahead.length) {
          const next = ahead.pop();
          if (next.text !== current.text) { back.push(current); return next; }
        }
        return null;
      },
      /**
       * Something else wrote into the note: it was `from` and is now `to`. What it wrote goes into every step too, so
       * that Undo and Redo take back only what was done here. A step that can't take it in goes, with those beyond it.
       */
      rebase(from, to) {
        typedAt = null;
        for (const steps of [back, ahead]) {
          for (let i = steps.length - 1; i >= 0; i--) {
            const next = carry(steps[i], from, to);
            if (next) steps[i] = next;
            else { steps.splice(0, i + 1); break; }
          }
        }
      },
      /** Another note: what was before isn't this one's to undo. */
      clear() { back.length = 0; ahead.length = 0; typedAt = null; },
      get size() { return { back: back.length, ahead: ahead.length }; },
    };
  }
  // ---- Lines, and which of one text are which of another ----
  const LINE = /^(\s*[-*] )\[([ xX])\] ?(.*)$/;
  function split(raw) {
    const m = LINE.exec(raw);
    return m ? { lead: m[1], done: m[2] !== ' ', words: m[3] } : { lead: null, done: null, words: raw };
  }
  const join = (l) => (l.lead === null ? l.words : `${l.lead}[${l.done ? 'x' : ' '}] ${l.words}`);

  /**
   * The lines two lists have in common, in order, as pairs of places. A table of every line against every line is made
   * only of what is small enough for one; a long note with much between is walked through instead.
   */
  function align(a, b) {
    const pairs = [];
    let head = 0, tail = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) { pairs.push([head, head]); head++; }
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const n = a.length - head - tail, m = b.length - head - tail;
    if (n * m <= 4e6) {
      const w = m + 1, same = new Uint32Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
        same[i * w + j] = a[head + i] === b[head + j] ? same[(i + 1) * w + j + 1] + 1 : Math.max(same[(i + 1) * w + j], same[i * w + j + 1]);
      }
      for (let i = 0, j = 0; i < n && j < m;) {
        if (a[head + i] === b[head + j]) pairs.push([head + i++, head + j++]);
        else if (same[(i + 1) * w + j] >= same[i * w + j + 1]) i++;
        else j++;
      }
    } else {
      const places = new Map(), used = new Map();
      for (let j = head; j < head + m; j++) { if (!places.has(b[j])) places.set(b[j], []); places.get(b[j]).push(j); }
      // Only near by: a line found far ahead would pass over everything between.
      for (let i = head, from = head; i < head + n; i++) {
        const at = places.get(a[i]);
        if (!at) continue;
        let k = used.get(a[i]) || 0;
        while (k < at.length && at[k] < from) k++;
        used.set(a[i], k);
        if (k < at.length && at[k] - from < 1000) { pairs.push([i, at[k]]); from = at[k] + 1; }
      }
    }
    for (let k = tail; k > 0; k--) pairs.push([a.length - k, b.length - k]);
    return pairs;
  }
  /** As `align`, but a line is the same line when its words are, and lines that only changed their words pair too. */
  function follow(a, b) {
    const pairs = align(a.map((l) => split(l).words), b.map((l) => split(l).words));
    const all = [];
    let i = 0, j = 0;
    for (const [x, y] of pairs.concat([[a.length, b.length]])) {
      if (x - i === y - j) for (; i < x; i++, j++) all.push([i, j]);
      if (x < a.length) all.push([x, y]);
      i = x + 1; j = y + 1;
    }
    return new Map(all);
  }

  /** One step of Undo or Redo with what something else wrote (`from` became `to`) put into it, or null if it can't be. */
  function carry(step, from, to) {
    const base = from.split('\n'), theirs = to.split('\n'), lines = step.text.split('\n');
    const now = follow(base, theirs), then = follow(base, lines);
    const change = new Map(), gone = new Set(), added = new Map(); // by place in the step
    for (let b = 0; b < base.length; b++) {
      const t = now.get(b), s = then.get(b);
      if (t === undefined) { if (s !== undefined) gone.add(s); continue; }
      if (theirs[t] === base[b]) continue;
      if (s === undefined) return null; // They changed a line that this step doesn't hold.
      const was = split(base[b]), other = split(theirs[t]), mine = split(lines[s]);
      for (const part of ['lead', 'done', 'words']) if (other[part] !== was[part]) mine[part] = other[part];
      if (mine.lead !== null && mine.done === null) mine.done = false;
      change.set(s, join(mine));
    }
    // What they added goes after the line it stood after, as far as the step holds it.
    const baseOf = new Map([...now].map(([b, t]) => [t, b]));
    let after = -1;
    for (let t = 0; t < theirs.length; t++) {
      if (baseOf.has(t)) { if (then.has(baseOf.get(t))) after = then.get(baseOf.get(t)); continue; }
      if (!added.has(after)) added.set(after, []);
      added.get(after).push(theirs[t]);
    }
    const out = [...(added.get(-1) || [])], moved = [];
    lines.forEach((line, s) => {
      moved[s] = out.length;
      if (!gone.has(s)) out.push(change.has(s) ? change.get(s) : line);
      if (added.has(s)) out.push(...added.get(s));
    });
    const point = (p) => ({ ...p, line: moved[p.line] ?? p.line });
    return {
      text: out.join('\n'),
      sel: step.sel && { start: point(step.sel.start), end: point(step.sel.end) },
      box: step.box >= 0 ? moved[step.box] ?? -1 : step.box,
    };
  }

  // A line as the file holds it: a box made by List has no `lead` yet, and the same box drawn again from the text
  // (Undo, Redo) has `lead: '- '`, yet they are one line.
  const keyOf = (l) => (l.task ? `${l.lead || '- '}[${l.done ? 'x' : ' '}] ${l.text}` : l.text);
  function countOf(lines) {
    const m = new Map();
    for (const l of lines) m.set(keyOf(l), (m.get(keyOf(l)) || 0) + 1);
    return m;
  }
  /** The lines of `before` that `after` no longer holds (`gone`, with their places), and those it still does. */
  function takenOut(before, after) {
    const kept = new Set(align(before.map(keyOf), after.map(keyOf)).map(([i]) => i));
    const gone = [], left = [];
    before.forEach((l, i) => { if (kept.has(i)) left.push(l); else gone.push({ i, l }); });
    return { gone, left };
  }
  /** The note as it was before `gone` was taken out of what `left` holds. */
  function wholeOf(gone, left) {
    const whole = left.slice();
    for (const { i, l } of gone) whole.splice(Math.min(i, whole.length), 0, l);
    return whole;
  }
  /**
   * "Put it back": the lines of `gone` that the note no longer holds, each where it stood. `left` is what stayed when
   * they were taken. `more` says of the same words what other offers, still standing, will bring back (`owed`), and how
   * many there were before any of them (`full`), so that each brings its own and no line is there twice. `order` is the
   * note with what had been taken before as well, so that lines of two offers come back in their own order.
   */
  function putBackTaken(now, gone, left, { owed = new Map(), full = new Map(), order } = {}) {
    const before = wholeOf(gone, left), seq = order || before;
    const placeIn = new Map(align(before.map(keyOf), seq.map(keyOf)));
    const here = new Map(align(seq.map(keyOf), now.map(keyOf))); // place in `seq` -> place now
    const has = countOf(now), stayed = countOf(left), taken = countOf(gone.map((g) => g.l)), added = new Map();
    const put = new Map(); // place in `now` -> lines that go in front of it
    // Of lines with the same words, first those that aren't found where they stood.
    const found = (g) => here.has(placeIn.get(g.i));
    for (const g of [...gone].sort((x, y) => found(x) - found(y))) {
      const { l } = g, i = placeIn.get(g.i) ?? g.i;
      const k = keyOf(l);
      const whole = Math.max(full.get(k) || 0, (stayed.get(k) || 0) + taken.get(k));
      if ((added.get(k) || 0) >= taken.get(k) || (has.get(k) || 0) + (owed.get(k) || 0) >= whole) continue; // Already there.
      // After the nearest line that stood before it and is still there; else before the nearest that came after it.
      let at = null;
      for (let b = i - 1; b >= 0 && at === null; b--) if (here.has(b)) at = here.get(b) + 1;
      for (let b = i + 1; b < seq.length && at === null; b++) if (here.has(b)) at = here.get(b);
      at ??= Math.min(i, now.length);
      if (!put.has(at)) put.set(at, []);
      put.get(at).push(l);
      has.set(k, (has.get(k) || 0) + 1);
      added.set(k, (added.get(k) || 0) + 1);
    }
    const out = [];
    for (let j = 0; j <= now.length; j++) {
      for (const l of put.get(j) || []) out.push(l);
      if (j < now.length) out.push(now[j]);
    }
    return out;
  }
  /**
   * What changed between two texts, as splices `[at, how many letters go, what comes]`, in order. A save sent while the
   * page is closing carries only these, since a browser lets such a request take no more than 64 KiB.
   */
  function splicesOf(from, to) {
    const a = from.split(/(?<=\n)/), b = to.split(/(?<=\n)/), out = [];
    let i = 0, j = 0, at = 0;
    for (const [x, y] of align(a, b).concat([[a.length, b.length]])) {
      const was = a.slice(i, x).join(''), is = b.slice(j, y).join('');
      if (was !== is) {
        let head = 0, tail = 0;
        while (head < was.length && head < is.length && was[head] === is[head]) head++;
        while (tail < was.length - head && tail < is.length - head && was[was.length - 1 - tail] === is[is.length - 1 - tail]) tail++;
        out.push([at + head, was.length - head - tail, is.slice(head, is.length - tail)]);
      }
      at += was.length + (a[x] || '').length;
      i = x + 1; j = y + 1;
    }
    return out;
  }
  /** A short mark of a text, so that the server knows which one the splices were made from. */
  function sumOf(text) {
    let sum = 2166136261;
    for (let i = 0; i < text.length; i++) {
      let c = text.charCodeAt(i);
      // Half a letter is written to a file as U+FFFD, and counts as that here too.
      if ((c & 0xf800) === 0xd800) {
        const pair = c < 0xdc00 ? (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00 : (text.charCodeAt(i - 1) & 0xfc00) === 0xd800;
        if (!pair) c = 0xfffd;
      }
      sum = Math.imul(sum ^ c, 16777619) >>> 0;
    }
    return `${text.length}:${sum}`;
  }
  /** What the bar says after "Take away the ticked ones", fitting the number (Canon decision 9). */
  function takenAwayOffer(n) {
    return n === 1
      ? { text: 'One ticked line was taken away.', button: 'Put it back' }
      : { text: `${n} ticked lines were taken away.`, button: 'Put them back' };
  }
  /**
   * Which of the page's own steps a key press asks for: 'undo', 'redo' or null. Heard wherever the focus is in Notes
   * (the note, a box, a button, a row of the list), so that a click elsewhere doesn't make the keys deaf; only the find
   * field keeps its own Undo for its own text, and with the note out of sight (the list alone, narrow) nothing is undone.
   */
  function undoKey(e, { noteShown, inFind }) {
    if (!noteShown || inFind || !(e.ctrlKey || e.metaKey) || e.altKey) return null;
    const key = String(e.key).toLowerCase();
    if (key === 'z') return e.shiftKey ? 'redo' : 'undo';
    if (key === 'y' && !e.shiftKey) return 'redo';
    return null;
  }
  if (typeof module === 'object' && module.exports) module.exports = { createHistory, putBackTaken, takenOut, wholeOf, countOf, takenAwayOffer, undoKey, splicesOf, sumOf };
  else { root.createHistory = createHistory; root.putBackTaken = putBackTaken; root.takenOut = takenOut; root.countOf = countOf; root.wholeOf = wholeOf; root.takenAwayOffer = takenAwayOffer; root.undoKey = undoKey; root.splicesOf = splicesOf; root.sumOf = sumOf; }
})(this);
