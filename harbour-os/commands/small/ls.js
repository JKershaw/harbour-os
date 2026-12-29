// Page: harbour-os/commands.md. Sorted by bytes, as in the C locale.
import fs from "node:fs";
import { run, out, parse, problem, reason, quote, Fail, setStatus, status } from "../lib/cli.js";
import { join, byName, userName, groupName, modeString, human, blocks } from "../lib/files.js";
import { strftime } from "../lib/date.js";

run("ls", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "laAhRtSr1dFinsgGopCxmUXvkcuqNLHZ", code: 2,
    long: { all: "a", "almost-all": "A", "human-readable": "h", recursive: "R", reverse: "r", directory: "d", "classify::": "F", inode: "i", "numeric-uid-gid": "n", size: "s", "no-group": "G", "color::": "color", "colour::": "color", "group-directories-first": "dirsfirst", "time-style:": "style", "full-time": "full", "sort:": "sort", "file-type": "filetype", si: "si", dereference: "L", "indicator-style:": "indicator", literal: "N", "quoting-style:": "quoting" },
  });
  for (const c of "XcuZ") if (o[c]) throw new Fail(`option -${c} is not supported by Harbour's ls`, 2);
  const last = (set) => opts.map(([k]) => k).filter((k) => set.includes(k)).pop();
  const long = !!(o.l || o.n || o.g || o.o || o.full);
  const tty = process.stdout.isTTY;
  const form = o["1"] ? "1" : o.C ? "C" : o.x ? "x" : o.m ? "m" : tty ? "C" : "1";
  const sortBy = o.sort ?? { t: "time", S: "size", U: "none", v: "version" }[last(["t", "S", "U", "v"])] ?? "name";
  if (!["time", "size", "none", "version", "name"].includes(sortBy)) throw new Fail(`--sort=${sortBy} is not supported`, 2);
  const all = o.a ? 2 : o.A || o.U ? 1 : 0;
  const colour = o.color === "always" || ((o.color === true || o.color === "auto") && tty);
  const classify = o.F || o.indicator === "classify" ? "F" : o.filetype ? "f" : o.p ? "p" : null;
  const style = o.full ? "full-iso" : o.style ?? process.env.TIME_STYLE;
  const size = (n) => (o.h ? human(n) : o.si ? human(n, true) : String(n));
  const blockCount = (st) => (o.h || o.si ? human(blocks(st) * 512, !!o.si) : String(Math.ceil(blocks(st) / 2)));
  const now = Date.now();
  const when = (ms) => {
    const d = new Date(ms);
    if (style === "full-iso") return strftime("%Y-%m-%d %H:%M:%S.%N %z", d);
    if (style === "long-iso") return strftime("%Y-%m-%d %H:%M", d);
    if (style?.startsWith("+")) return strftime(style.slice(1), d);
    const recent = ms > now - 15778476e3 && ms <= now;
    if (style === "iso") return strftime(recent ? "%m-%d %H:%M" : "%Y-%m-%d ", d);
    return strftime(recent ? "%b %e %H:%M" : "%b %e  %Y", d);
  };
  const shown = (name) => (!tty || o.N || o.quoting === "literal" ? name : /[\s'"$&*()\[\]{}<>;|\\?!`^]|^[#~]/.test(name) ? (name.includes("'") ? `"${name}"` : `'${name.replace(/[\x00-\x1f]/g, "?")}'`) : name.replace(/[\x00-\x1f\x7f]/g, "?"));
  const paint = (e, text) => {
    if (!colour) return text;
    const st = e.st;
    const c = !st ? null : st.isDirectory() ? "01;34" : st.isSymbolicLink() ? "01;36" : st.mode & 0o111 ? "01;32" : /\.(tar|tgz|gz|zip|bz2|xz)$/.test(e.name) ? "01;31" : /\.(png|jpe?g|gif|svg|webp|ico)$/.test(e.name) ? "01;35" : null;
    return c ? `\x1b[0m\x1b[${c}m${text}\x1b[0m` : text;
  };
  const mark = (st) => {
    if (!classify || !st) return "";
    if (st.isDirectory()) return "/";
    if (classify === "p") return "";
    if (st.isSymbolicLink()) return "@";
    if (st.isFIFO()) return "|";
    if (st.isSocket()) return "=";
    return classify === "F" && st.mode & 0o111 ? "*" : "";
  };
  const needStat = long || o.i || o.s || classify || colour || o.R || o.dirsfirst || sortBy === "time" || sortBy === "size";

  function entry(name, path, follow) {
    const e = { name, path, st: null };
    try { e.st = follow ? fs.statSync(path) : fs.lstatSync(path); } catch (x) {
      try { e.st = fs.lstatSync(path); } catch { if (x.code !== "ENOENT" || needStat) { problem(`cannot access ${quote(path)}: ${reason(x)}`, 1); } }
    }
    return e;
  }
  function sort(entries) {
    if (sortBy !== "none") {
      const compare = sortBy === "time" ? (a, b) => (b.st?.mtimeMs ?? 0) - (a.st?.mtimeMs ?? 0) || byName(a.name, b.name)
        : sortBy === "size" ? (a, b) => (b.st?.size ?? 0) - (a.st?.size ?? 0) || byName(a.name, b.name)
        : sortBy === "version" ? (a, b) => a.name.localeCompare(b.name, "en", { numeric: true })
        : (a, b) => byName(a.name, b.name);
      entries.sort(compare);
      if (o.r) entries.reverse();
    }
    if (o.dirsfirst) entries.sort((a, b) => Number(!!b.st?.isDirectory()) - Number(!!a.st?.isDirectory()));
    return entries;
  }
  async function print(entries, folder) {
    const widest = (f) => Math.max(0, ...entries.map((e) => (e.st ? String(f(e)).length : 1)));
    const inode = o.i ? widest((e) => e.st.ino) : 0;
    const block = o.s ? widest((e) => blockCount(e.st)) : 0;
    if (folder && (long || o.s)) {
      const total = entries.reduce((n, e) => n + (e.st ? blocks(e.st) : 0), 0);
      out(`total ${o.h || o.si ? human(total * 512, !!o.si) : Math.ceil(total / 2)}\n`);
    }
    const front = (e) => (o.i ? String(e.st?.ino ?? "?").padStart(inode) + " " : "") + (o.s ? (e.st ? blockCount(e.st) : "?").padStart(block) + " " : "");
    if (long) {
      const links = widest((e) => e.st.nlink);
      const owner = (e) => (o.n ? String(e.st.uid) : userName(e.st.uid));
      const group = (e) => (o.n ? String(e.st.gid) : groupName(e.st.gid));
      const users = o.g ? 0 : widest(owner), groups = o.G || o.o ? 0 : widest(group);
      const sizes = widest((e) => size(e.st.size));
      for (const e of entries) {
        const { st } = e;
        if (!st) continue;
        let name = paint(e, shown(e.name));
        if (st.isSymbolicLink()) {
          let to = "?";
          try { to = fs.readlinkSync(e.path); } catch { /* gone */ }
          let target = null;
          try { target = fs.statSync(e.path); } catch { /* broken */ }
          name += " -> " + paint({ name: to, st: target }, shown(to)) + mark(target);
        } else name += mark(st);
        await out(front(e) + modeString(st) + " " + String(st.nlink).padStart(links) + " " + (o.g ? "" : owner(e).padEnd(users) + " ") + (groups ? group(e).padEnd(groups) + " " : "") + size(st.size).padStart(sizes) + " " + when(st.mtimeMs) + " " + name + "\n");
      }
      return;
    }
    const cells = entries.map((e) => ({ text: front(e) + paint(e, shown(e.name)) + mark(e.st), width: [...(front(e) + shown(e.name) + mark(e.st))].length }));
    const width = process.stdout.columns || Number(process.env.COLUMNS) || 80;
    if (form === "1") { for (const c of cells) await out(c.text + "\n"); return; }
    if (form === "m") { let line = "", used = 0; cells.forEach((c, i) => { const piece = c.text + (i < cells.length - 1 ? "," : ""); if (used && used + c.width + 2 > width) { line += "\n"; used = 0; } else if (used) { line += " "; used++; } line += piece; used += c.width + 1; }); if (cells.length) out(line + "\n"); return; }
    if (!cells.length) return;
    // As the original: the most columns that fit.
    let rows = 1, cols = Math.min(cells.length, Math.max(1, Math.floor(width / 3))), widths = [];
    for (; cols >= 1; cols--) {
      rows = Math.ceil(cells.length / cols);
      widths = Array(cols).fill(0);
      cells.forEach((c, i) => { const col = form === "x" ? i % cols : Math.floor(i / rows); widths[col] = Math.max(widths[col], c.width); });
      if (widths.reduce((a, b) => a + b + 2, -2) <= width || cols === 1) break;
    }
    for (let r = 0; r < rows; r++) {
      let line = "", column = 0;
      for (let k = 0; k < cols; k++) {
        const i = form === "x" ? r * cols + k : k * rows + r;
        if (i >= cells.length) continue;
        const next = form === "x" ? i + 1 : i + rows;
        line += cells[i].text;
        // The original fills the gap with tabs where it can.
        if (next < cells.length && k < cols - 1) {
          let from = column + cells[i].width;
          const to = column + widths[k] + 2;
          while (from < to) {
            if (Math.floor(to / 8) > Math.floor((from + 1) / 8)) { line += "\t"; from += 8 - (from % 8); } else { line += " "; from++; }
          }
        }
        column += widths[k] + 2;
      }
      out(line + "\n");
    }
  }

  const files = [], folders = [];
  for (const a of args.length ? args : ["."]) {
    let st;
    try {
      st = fs.lstatSync(a);
      if (st.isSymbolicLink() && (o.L || o.H || (!long && !o.d && !classify))) { try { st = fs.statSync(a); } catch { /* broken: show the link */ } }
    } catch (e) { problem(`cannot access ${quote(a)}: ${reason(e)}`, 2); continue; }
    (st.isDirectory() && !o.d ? folders : files).push({ name: a, path: a, st });
  }
  await print(sort(files), false);
  let first = !files.length;
  const several = args.length > 1 || o.R;
  async function folder(e, top) {
    let names;
    try { names = fs.readdirSync(e.path); } catch (x) { problem(`cannot open directory ${quote(e.path)}: ${reason(x)}`, top ? 2 : 1); return; }
    if (all < 2) names = names.filter((n) => all || n[0] !== ".");
    const entries = names.map((n) => (needStat ? entry(n, join(e.path, n), o.L) : { name: n, path: join(e.path, n), st: null }));
    if (all === 2) entries.push(entry(".", e.path, true), entry("..", join(e.path, ".."), true));
    sort(entries);
    if (several) { out(`${first ? "" : "\n"}${shown(e.path)}:\n`); }
    first = false;
    await print(entries, true);
    if (o.R) for (const c of entries) if (c.st?.isDirectory() && c.name !== "." && c.name !== "..") await folder({ path: join(e.path, c.name), name: c.name, st: c.st }, false);
  }
  for (const f of sort(folders)) await folder(f, true);
}, { failure: 2 });
