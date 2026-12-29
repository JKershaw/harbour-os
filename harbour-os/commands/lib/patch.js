// Page: harbour-os/commands.md. Reading unified diffs and laying them on files, for `patch` and `git apply`.
// Text is kept as latin1 here, one character for each byte, so that every byte comes through.

/** A name as git writes it, out of its quotes. */
const unquote = (s) => (s[0] === '"' ? s.slice(1, s.lastIndexOf('"')).replace(/\\([0-7]{3}|.)/g, (_, c) => (c.length === 3 ? String.fromCharCode(parseInt(c, 8)) : { n: "\n", t: "\t", a: "\x07", b: "\b", f: "\f", r: "\r", v: "\v" }[c] ?? c)) : s);
const named = (s) => Buffer.from(unquote(s), "latin1").toString("utf8");
/** The name on a `---` or `+++` line: what stands before a tab, which a date may follow. */
const header = (line) => { const s = line.slice(4).replace(/\r?\n$/, ""); return named(s[0] === '"' ? s : s.split("\t")[0]); };

export class Corrupt extends Error {
  constructor(line) { super(`corrupt patch at line ${line}`); this.line = line; }
}

/** The files that a patch speaks of, each with its hunks. */
export function parsePatch(bytes) {
  const lines = bytes.toString("latin1").split(/(?<=\n)/);
  const files = [];
  let f = null, i = 0;
  const fresh = () => { f = { old: null, new: null, hunks: [], git: false }; files.push(f); return f; };
  while (i < lines.length) {
    const l = lines[i], bare = l.replace(/\r?\n$/, "");
    let m;
    if (bare.startsWith("diff --git ")) {
      fresh().git = true;
      const two = /^diff --git ("(?:[^"\\]|\\.)*"|a\/.*?) ("(?:[^"\\]|\\.)*"|b\/.*)$/.exec(bare);
      if (two) [f.old, f.new] = [named(two[1]), named(two[2])];
      i++;
    } else if (f?.git && !f.hunks.length && (m = /^(old mode|new mode|deleted file mode|new file mode|rename from|rename to|copy from|copy to|index|similarity index|dissimilarity index) (.*)$/.exec(bare))) {
      const [, what, v] = m;
      if (what === "old mode") f.oldMode = parseInt(v, 8);
      if (what === "new mode") f.newMode = parseInt(v, 8);
      if (what === "deleted file mode") { f.deleted = true; f.oldMode = parseInt(v, 8); }
      if (what === "new file mode") { f.created = true; f.newMode = parseInt(v, 8); }
      if (what === "rename from") { f.rename = true; f.from = named(v); }
      if (what === "rename to") f.to = named(v);
      if (what === "copy from") { f.copy = true; f.from = named(v); }
      if (what === "copy to") f.to = named(v);
      if (what === "index") { const x = /^([0-9a-f]+)\.\.([0-9a-f]+)(?: (\d+))?/.exec(v); if (x) { f.ids = [x[1], x[2]]; if (x[3]) f.oldMode = f.newMode = parseInt(x[3], 8); } }
      i++;
    } else if (f?.git && (/^GIT binary patch/.test(bare) || /^Binary files .* differ$/.test(bare))) {
      f.binary = true; i++;
    } else if (bare.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      if (!f?.git || f.hunks.length || f.seen) fresh();
      f.seen = true;
      // What follows the name, such as a date. A `.rej` file keeps it.
      f.stamps = [l, lines[i + 1]].map((x) => /\t.*$/.exec(x.replace(/\r?\n$/, ""))?.[0] ?? "");
      const a = header(l), b = header(lines[i + 1]);
      if (a === "/dev/null") f.created = true; else f.old = a;
      if (b === "/dev/null") f.deleted = true; else f.new = b;
      if (f.created) f.old = null;
      if (f.deleted) f.new = null;
      // Some patches say that a file is new or gone only by the date 1970.
      i += 2;
    } else if (f && (m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(bare))) {
      const h = { oldStart: +m[1], oldCount: m[2] === undefined ? 1 : +m[2], newStart: +m[3], newCount: m[4] === undefined ? 1 : +m[4], tail: m[5], lines: [] };
      let a = h.oldCount, b = h.newCount;
      for (i++; a > 0 || b > 0 || lines[i]?.[0] === "\\"; i++) {
        let x = lines[i];
        if (x === undefined) throw new Corrupt(i + 1);
        if (x[0] === "\\") { const last = h.lines.at(-1); if (last) last.s = last.s.replace(/\n$/, ""); continue; }
        // A context line that lost its space on the way.
        if (x === "\n") x = " \n";
        const t = x[0];
        if (t !== " " && t !== "-" && t !== "+") throw new Corrupt(i + 1);
        if (t !== "+") a--;
        if (t !== "-") b--;
        h.lines.push({ t, s: x.slice(1) });
      }
      if (a < 0 || b < 0) throw new Corrupt(i);
      f.hunks.push(h);
    } else {
      if (bare.startsWith("@@ ")) throw new Corrupt(i + 1);
      i++;
    }
  }
  return files;
}

/** The same patch, the other way round. */
export const reversed = (f) => ({
  ...f, old: f.new, new: f.old, created: f.deleted, deleted: f.created, oldMode: f.newMode, newMode: f.oldMode, from: f.to, to: f.from, stamps: f.stamps && [f.stamps[1], f.stamps[0]], ids: f.ids && [f.ids[1], f.ids[0]],
  hunks: f.hunks.map((h) => {
    const lines = [];
    let minus = [], plus = [];
    const out = () => { lines.push(...plus.map((x) => ({ t: "-", s: x.s })), ...minus.map((x) => ({ t: "+", s: x.s }))); minus = []; plus = []; };
    for (const x of h.lines) if (x.t === "-") minus.push(x); else if (x.t === "+") plus.push(x); else { out(); lines.push(x); }
    out();
    return { oldStart: h.newStart, oldCount: h.newCount, newStart: h.oldStart, newCount: h.oldCount, tail: h.tail, lines };
  }),
});

export const splitLines = (text) => (text ? text.split(/(?<=\n)/) : []);

/**
 * Lays hunks on the lines of a file. A hunk may have moved; with `fuzz` some of its outer context may differ.
 * `strict` is git's way: a hunk with no context before it belongs at the start, with none after it at the end.
 * @returns {{lines: string[], done: {hunk: number, ok: boolean, at?: number, offset?: number, fuzz?: number}[]}}
 */
export function applyHunks(source, hunks, { fuzz = 0, strict = false } = {}) {
  const out = [], done = [];
  let taken = 0, offset = 0;
  hunks.forEach((h, n) => {
    const leading = h.lines.findIndex((x) => x.t !== " "), trailing = [...h.lines].reverse().findIndex((x) => x.t !== " ");
    let found = null;
    for (let f = 0; f <= fuzz && !found; f++) {
      const most = Math.max(leading, trailing);
      // The side with less context loses it last, as GNU patch does it.
      const head = Math.max(0, Math.min(leading, leading + f - most)), tail = Math.max(0, Math.min(trailing, trailing + f - most));
      if (f && !head && !tail) continue;
      const part = h.lines.slice(head, h.lines.length - tail);
      const want = part.filter((x) => x.t !== "+").map((x) => x.s);
      const guess = (h.oldCount ? h.oldStart - 1 : h.oldStart) + head + offset;
      const fits = (p) => p >= taken && p + want.length <= source.length && want.every((s, k) => source[p + k] === s);
      const start = h.oldStart <= 1 && (strict || leading + f < most), end = strict ? trailing === 0 : trailing + f < most;
      for (let d = 0; d <= source.length + 1 && !found; d++) {
        for (const p of d ? [guess - d, guess + d] : [guess]) {
          if (!fits(p) || (start && p !== 0) || (end && p + want.length !== source.length)) continue;
          // Lines that are only added go where the hunk says, or nowhere.
          found = { p, part, size: want.length, head, f };
          break;
        }
        if (!want.length) break;
      }
      if (!want.length && !found && guess >= taken && guess <= source.length + head) found = { p: Math.min(guess, source.length), part, size: 0, head, f };
    }
    if (!found) { done.push({ hunk: n + 1, ok: false, at: h.newStart + offset }); return; }
    const { p, part, size, head, f } = found;
    out.push(...source.slice(taken, p));
    let k = p;
    for (const x of part) {
      if (x.t === "+") out.push(x.s);
      else if (x.t === " ") out.push(source[k++]);
      else k++;
    }
    taken = p + size;
    const moved = p - head - (h.oldCount ? h.oldStart - 1 : h.oldStart);
    done.push({ hunk: n + 1, ok: true, at: h.newStart + moved, offset: moved, fuzz: f });
    offset = moved;
  });
  out.push(...source.slice(taken));
  return { lines: out, done };
}

/** A hunk as it was written, for a file of rejects. */
export const hunkText = (h) => {
  const range = (s, c) => (c === 1 ? String(s) : `${s},${c}`);
  return `@@ -${range(h.oldStart, h.oldCount)} +${range(h.newStart, h.newCount)} @@${h.tail}\n` + h.lines.map((x) => x.t + x.s + (x.s.endsWith("\n") ? "" : "\n\\ No newline at end of file\n")).join("");
};
