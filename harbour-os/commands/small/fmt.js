// Page: harbour-os/commands.md. Lines are broken where the whole paragraph comes out most even, as coreutils does it.
import { run, out, parse, chunks, problem, reason, Fail, quote, status, decode } from "../lib/cli.js";

const square = (n) => n * n;
const short = (n) => square(n * 10);
const LINE = square(70), SENTENCE = square(50), NOBREAK = square(600), PAREN = square(40), PUNCT = square(40);

/** Where to break one paragraph: gives the lines, each a list of words. */
function breakUp(words, first, other, width, goal) {
  // The last word of a paragraph ends its sentence.
  words.at(-1).period = words.at(-1).final = true;
  const n = words.length, best = new Array(n + 1), next = new Array(n + 1), length = new Array(n + 1);
  best[n] = 0;
  const base = (i) => {
    let cost = LINE;
    const w = words[i], before = words[i - 1];
    if (i > 0) {
      if (before.period) cost += before.final ? -SENTENCE : NOBREAK;
      else if (before.punct) cost -= PUNCT;
      else if (i > 1 && words[i - 2].final) cost += square(200) / (before.length + 2) | 0;
    }
    if (w.paren) cost -= PAREN;
    else if (w.final) cost += square(150) / (w.length + 2) | 0;
    return cost;
  };
  for (let start = n - 1; start >= 0; start--) {
    let least = Infinity, len = (start === 0 ? first : other) + words[start].length;
    for (let w = start;;) {
      w++;
      let cost = best[w];
      if (w !== n) {
        cost += short(goal - len);
        if (next[w] !== n) cost += short(len - length[w]) / 2;
      }
      if (cost < least) { least = cost; next[start] = w; length[start] = len; }
      if (w === n) break;
      len += words[w - 1].space + words[w].length;
      if (len >= width) break;
    }
    best[start] = least + base(start);
  }
  const lines = [];
  for (let i = 0; i < n; i = next[i]) lines.push(words.slice(i, next[i]));
  return lines;
}
const column = (text, from = 0) => { let c = from; for (const x of text) c = x === "\t" ? (Math.floor(c / 8) + 1) * 8 : c + 1; return c; };
function wordsOf(text, start, uniform) {
  const words = [];
  let col = start;
  for (const m of text.matchAll(/([^ \t\v\f\r]+)([ \t\v\f\r]*)/g)) {
    const [, word, gap] = m;
    const bytes = Buffer.byteLength(word);
    const after = column(gap, col + bytes) - col - bytes;
    const bare = word.replace(/["')\]]+$/, "");
    const period = /[.?!]$/.test(bare);
    const end = m.index + m[0].length >= text.length;
    const final = period && (end || after > 1);
    words.push({ word, length: bytes, paren: /^["'(\[`]/.test(word), punct: /[!-\/:-@\[-`{-~]$/.test(word), period, final, space: end || uniform ? (final ? 2 : 1) : after });
    col += bytes + after;
  }
  return words;
}

run("fmt", async (argv) => {
  if (/^-\d+$/.test(argv[0] ?? "")) argv = ["-w", argv[0].slice(1), ...argv.slice(1)];
  const { o, args } = parse(argv, { short: "w:g:sup:", long: { "width:": "w", "goal:": "g", "split-only": "s", "uniform-spacing": "u", "prefix:": "p" } });
  const number = (t) => { if (!/^\d+$/.test(t) || Number(t) > 2500) throw new Fail(`invalid width: ${quote(t)}`); return Number(t); };
  let width = o.w === undefined ? 75 : number(o.w), goal;
  if (o.g !== undefined) { goal = number(o.g); if (o.w === undefined) width = goal + 10; else if (goal > width) throw new Fail(`invalid width: ${quote(o.g)}`); }
  else goal = Math.floor((width * 187) / 200);
  const prefix = (o.p ?? "").replace(/ +$/, ""), lead = column(/^ */.exec(o.p ?? "")[0]);
  let paragraph = [], indent = null, tabs = false, encoding = "utf8";
  const put = (text) => out(text + "\n", encoding);
  const margin = (n) => (tabs ? "\t".repeat(Math.floor(n / 8)) + " ".repeat(n % 8) : " ".repeat(n));
  const emit = async (words, start) => put((prefix ? " ".repeat(lead) + prefix + margin(Math.max(0, start - lead - prefix.length)) : margin(start)) + words.map((w, i) => w.word + (i < words.length - 1 ? " ".repeat(w.space) : "")).join(""));
  const flush = async () => {
    if (indent === null) return;
    const words = paragraph; paragraph = [];
    const start = indent; indent = null;
    for (const line of breakUp(words, start, start, width, goal)) await emit(line, start);
  };
  const feed = async (bytes) => {
    let [line, how] = decode(bytes);
    if (encoding !== how && paragraph.length) await flush();
    encoding = how;
    const space = /^[ \t]*/.exec(line)[0];
    let at = column(space), rest = line.slice(space.length);
    if (prefix) {
      if (!rest.startsWith(prefix) || at < lead) { await flush(); await put(line); return; }
      const after = rest.slice(prefix.length), gap = /^[ \t]*/.exec(after)[0];
      at = column(gap, at + prefix.length); rest = after.slice(gap.length);
    }
    if (!rest) { await flush(); await put(prefix ? line.replace(/[ \t]+$/, "") : ""); return; }
    if (indent !== null && (o.s || at !== indent)) await flush();
    if (indent === null) { indent = at; tabs = space.includes("\t"); }
    paragraph.push(...wordsOf(rest, at, o.u));
    // A paragraph without an end is broken as it comes.
    if (paragraph.length > 5000) {
      const lines = breakUp(paragraph, indent, indent, width, goal);
      paragraph = lines.splice(Math.floor(lines.length / 2)).flat();
      for (const l of lines) await emit(l, indent);
    }
  };
  for (const file of args.length ? args : ["-"]) {
    try {
      let rest = Buffer.alloc(0);
      for await (const c of chunks(file)) {
        const all = rest.length ? Buffer.concat([rest, c]) : c;
        let from = 0, at;
        while ((at = Uint8Array.prototype.indexOf.call(all, 10, from)) >= 0) { await feed(all.subarray(from, at)); from = at + 1; }
        rest = Buffer.from(all.subarray(from));
      }
      if (rest.length) await feed(rest);
    } catch (e) {
      if (!e.code || e.fail) throw e;
      problem(`cannot open ${quote(file)} for reading: ${reason(e)}`);
    }
    await flush();
  }
  return status;
});
