// Page: harbour-os/commands.md. Searching one file, as grep and rg both do it.
import { out, chunks, lineBatches, decode, flush, indexOf, readAll } from "./cli.js";

/**
 * @param {string} file path, or "-"
 * @param {object} how matcher (test and all), invert, max, before, after, and the print options
 * @returns {Promise<{count: number, binary: boolean}>}
 */
export async function searchFile(file, how, shown) {
  const { matcher, invert, max = Infinity, before = 0, after = 0, delim = 10 } = how;
  let count = 0, matches = 0, number = 0, offset = 0, trailing = 0, binary = null, said = false;
  const held = [];
  const show = printer(how, shown);
  const source = chunks(file);
  let first = await source.next();
  binary = how.text ? false : !first.done && first.value.includes(0) && delim === 10;
  if (binary && how.skipBinary) return { count: 0, matches: 0, binary: false };
  let read = 0, at = -1;
  const all = (async function* () { while (!first.done) { if (!how.text && delim === 10 && at < 0) { const zero = indexOf(first.value, 0, 0); if (zero >= 0) { binary = true; at = read + zero; } } read += first.value.length; yield first.value; first = await source.next(); } })();
  outer: for await (const batch of lineBatches(all, delim)) {
    for (const line of batch) {
      const bytes = line.length;
      const body = line[bytes - 1] === delim ? line.subarray(0, bytes - 1) : line;
      const [s, enc] = decode(body);
      number++;
      const row = { s, enc, number, offset, bytes };
      offset += bytes;
      const hit = count < max && matcher.test(s) !== !!invert;
      if (hit) {
        count++;
        if (how.countAll) for (const _ of matcher.all(s)) matches++;
        if (how.stopAtFirst) break outer;
        if (!how.quiet) {
          if (binary) said = true;
          else {
            while (held.length) show(held.shift(), "-", false);
            await show(row, ":", true);
          }
        }
        trailing = after;
      } else if (!how.quiet && !binary) {
        if (trailing > 0) { trailing--; await show(row, "-", false); }
        else if (before) { held.push(row); if (held.length > before) held.shift(); }
      }
      if (count >= max && trailing <= 0) break outer;
    }
    if (how.lineBuffered) flush();
  }
  return { count, matches, binary: binary && said, at };
}

/** The same with `rg -U`: a match may go over several lines, so all of the file is looked at together. */
export async function searchWhole(file, how, shown) {
  const { matcher, invert, max = Infinity, before = 0, after = 0 } = how;
  const all = await readAll(file);
  const binary = !how.text && all.subarray(0, 65536).includes(0);
  if (binary && how.skipBinary) return { count: 0, matches: 0, binary: false };
  const text = all.toString("utf8");
  // Where each line starts, in the text and in the bytes.
  const starts = [0], places = [0];
  for (let i = 0; (i = text.indexOf("\n", i) + 1) > 0 && i < text.length;) starts.push(i);
  for (let i = 0; (i = indexOf(all, 10, i) + 1) > 0 && i < all.length;) places.push(i);
  const total = text ? starts.length : 0;
  const lineAt = (at) => { let a = 0, b = total - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= at) a = m; else b = m - 1; } return a; };
  // Matches on the same lines, or on lines that follow each other, are one, as in the original.
  let groups = [], matches = 0;
  for (const m of matcher.all(text)) {
    // Nothing is after the last line's end.
    if (m.index === text.length && (text.endsWith("\n") || !total || groups.at(-1)?.to === total - 1)) break;
    const stop = m.index + m[0].length;
    const from = lineAt(m.index), to = lineAt(Math.max(m.index, stop - 1)), last = groups.at(-1);
    if (last && from <= last.to + 1) { last.to = Math.max(last.to, to); last.found.push([m.index, stop]); }
    else { if (!invert && groups.length >= max) break; groups.push({ from, to, found: [[m.index, stop]] }); }
    matches++;
    if (how.stopAtFirst && !invert) break;
  }
  if (invert) {
    const taken = new Set(groups.flatMap((g) => Array.from({ length: g.to - g.from + 1 }, (_, i) => g.from + i)));
    groups = Array.from({ length: total }, (_, i) => i).filter((i) => !taken.has(i)).slice(0, max).map((i) => ({ from: i, to: i, found: [] }));
  }
  const count = invert ? groups.length : matches;
  if (how.quiet || binary || !count) return { count, matches, binary: binary && !how.quiet && count > 0, at: binary ? indexOf(all, 0, 0) : -1 };
  const show = printer(how, shown);
  const row = (i) => {
    const line = all.subarray(places[i], places[i + 1] ?? all.length);
    const [s, enc] = decode(line.at(-1) === 10 ? line.subarray(0, -1) : line);
    return { s, enc, number: i + 1, offset: places[i], bytes: line.length };
  };
  let next = 0;
  for (const [n, g] of groups.entries()) {
    for (let i = Math.max(next, g.from - before); i < g.from; i++) await show(row(i), "-", false);
    const rows = [];
    for (let i = g.from; i <= g.to; i++) {
      const r = { ...row(i), spans: [], columns: [], begins: [], inAll: g.found.length };
      const size = r.s.length;
      for (const [a, b] of g.found) if (a <= starts[i] + size && (b > starts[i] || (a === b && a === starts[i]))) {
        // A piece of a match with nothing on this line isn't shown, but an empty match is.
        if (how.only && a !== b && (a === starts[i] + size || size === 0)) continue;
        r.begins.push(a >= starts[i]);
        r.spans.push([Math.max(0, a - starts[i]), Math.min(size, b - starts[i])]);
        r.columns.push(column(text.slice(starts[lineAt(a)], a)));
      }
      r.column = column(text.slice(starts[g.from], g.found[0]?.[0] ?? starts[g.from]));
      rows.push(r);
    }
    for (const r of rows) await show(r, ":", true);
    next = g.to + 1;
    const until = Math.min(total, next + after, groups[n + 1]?.from ?? total);
    for (; next < until; next++) await show(row(next), "-", false);
  }
  return { count, matches, binary: false };
}
const column = (before) => Buffer.byteLength(before) + 1;

/** Prints one line of a file: (row, ":" or "-", whether it is one that was looked for). */
function printer(how, shown) {
  const { matcher, invert, before = 0, after = 0, delim = 10, label } = how;
  const end = delim === 10 ? "\n" : "\0";
  let lastShown = 0;
  return (row, sep, matches) => {
    if ((before || after) && shown.any && (row.number > lastShown + 1 || !lastShown) && how.separator !== null) out((how.separator ?? "--") + "\n");
    shown.any = true; lastShown = row.number;
    const prefix = (column, at) => {
      let p = "";
      if (label !== null) p += how.paint(35, label) + (how.nul ? "\0" : how.paint(36, sep));
      if (how.numbers) p += how.paint(32, row.number) + how.paint(36, sep);
      if (how.column && column !== null) p += column + sep;
      if (how.offsets) p += (row.offset + at) + sep;
      return p;
    };
    const spans = matches && !invert ? (row.spans ?? (how.only || how.colour || how.column || how.each || (how.limit && how.colour) ? [...matcher.all(row.s)].map((m) => [m.index, m.index + m[0].length]) : null)) : null;
    const columnOf = (i) => row.columns?.[i] ?? Buffer.byteLength(row.s.slice(0, spans[i][0]), row.enc) + 1;
    const long = (bytes) => how.limit && bytes > how.limit;
    if (how.only) {
      if (invert || !matches) return;
      for (const [i, [from, to]] of spans.entries()) {
        const text = row.s.slice(from, to);
        // For grep an empty match is nothing to show.
        if (!text && !how.empty) continue;
        out(prefix(columnOf(i), Buffer.byteLength(row.s.slice(0, from), row.enc)));
        if (!long(Buffer.byteLength(text, row.enc))) out(how.paint("01;31", text) + end, row.enc);
        else out((how.preview ? shorten(text, how.limit)[0] + " [... omitted end of long line]" : "[Omitted long matching line]") + end, row.enc);
      }
      return;
    }
    const trimmed = how.trim ? row.s.length - row.s.replace(/^[\t\n\v\f\r ]+/, "").length : 0;
    const body = row.s.slice(trimmed);
    const paint = (s, length) => {
      if (!spans || !how.colour) return s;
      let painted = "", at = 0;
      for (let n = 0; n < spans.length; n++) {
        let [from, to] = spans[n];
        from = Math.max(at, from - trimmed); to = Math.min(to - trimmed, length);
        if (to <= from) continue;
        while (spans[n + 1] && spans[n + 1][0] - trimmed === to) to = Math.min(spans[++n][1] - trimmed, length);
        painted += s.slice(at, from) + how.paint("01;31", s.slice(from, to)); at = to;
      }
      return painted + s.slice(at);
    };
    const line = () => {
      if (!long(row.bytes - trimmed)) return paint(body, body.length) + end;
      const counted = spans && (how.colour || how.column);
      if (!how.preview) return `[Omitted long ${!matches ? "context line" : counted ? `line with ${row.inAll ?? spans.length} matches` : "matching line"}]${end}`;
      const [text, length] = shorten(body, how.limit);
      const left = counted ? spans.filter(([from]) => from - trimmed >= length).length : 0;
      return `${paint(text, length)}${counted ? ` [... ${left} more match${left === 1 ? "" : "es"}]` : " [... omitted end of long line]"}${end}`;
    };
    if (how.each && spans) {
      // A match is one line here, however many it goes over.
      for (const i of spans.keys()) if (!row.begins || row.begins[i]) { out(prefix(columnOf(i), 0)); out(line(), row.enc); }
      return out("");
    }
    out(prefix(spans ? row.column ?? (how.column && spans.length ? columnOf(0) : null) : null, 0), "utf8");
    return out(line(), row.enc);
  };
}
/** The first `limit` letters. */
const shorten = (text, limit) => { const s = [...text].slice(0, limit).join(""); return [s, s.length]; };
