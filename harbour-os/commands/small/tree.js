// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, Fail, integer, note } from "../lib/cli.js";
import { join, list, human } from "../lib/files.js";
import { glob } from "../lib/regex.js";
import { rulesOf } from "../lib/ignore.js";
run("tree", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "adfiL:I:P:shnCF", long: { dirsfirst: "dirsfirst", noreport: "noreport", gitignore: "gitignore", prune: "prune", matchdirs: "matchdirs", "ignore-case": "ignorecase", charset: "charset" } });
  if (o.matchdirs) throw new Fail("--matchdirs is not supported");
  if (o.charset !== undefined) note("--charset is ignored");
  const depth = o.L === undefined ? Infinity : integer(o.L, "level");
  if (depth < 1) throw new Fail("Invalid level, must be greater than 0.");
  const globs = (k) => opts.filter(([x]) => x === k).flatMap(([, v]) => v.split("|")).map((g) => glob(g, { ignoreCase: o.ignorecase }));
  const exclude = globs("I"), include = globs("P");
  const plain = /^(C|POSIX)$/.test(process.env.LC_ALL || process.env.LC_CTYPE || "");
  const [tee, ell, bar] = plain ? ["|-- ", "`-- ", "|   "] : ["├── ", "└── ", "│\u00a0\u00a0 "];
  const colour = o.C || (process.stdout.isTTY && !o.n);
  let dirs = 0, files = 0, code = 0;
  function read(dir, level, rules) {
    let names;
    try { names = list(dir); } catch { code = 2; return null; }
    const own = o.gitignore && rulesOf(dir, [".gitignore"]);
    const judges = own ? [...rules, { from: dir, judge: own }] : rules;
    let items = [];
    for (const name of names) {
      if (!o.a && name[0] === ".") continue;
      const path = join(dir, name);
      let st;
      try { st = fs.lstatSync(path); } catch { continue; }
      let folder = st.isDirectory();
      let link = null;
      if (st.isSymbolicLink()) { link = fs.readlinkSync(path); try { folder = fs.statSync(path).isDirectory(); } catch { /* broken */ } }
      if (exclude.some((r) => r.test(name))) continue;
      if (include.length && !folder && !include.some((r) => r.test(name))) continue;
      if (o.d && !folder) continue;
      let skip = false;
      for (const j of judges) { const v = j.judge(path.slice(j.from.length + 1), folder); if (v !== null) skip = v; }
      if (skip || (o.gitignore && name === ".git")) continue;
      items.push({ name, path, st, link, folder });
    }
    if (o.dirsfirst) items = [...items.filter((x) => x.folder), ...items.filter((x) => !x.folder)];
    for (const item of items) if (item.folder && !item.link && level < depth) item.children = read(item.path, level + 1, judges);
    if (o.prune) items = items.filter((x) => !x.folder || x.link || x.children?.length);
    return items;
  }
  async function print(items, lead) {
    for (let i = 0; i < items.length; i++) {
      const e = items[i], last = i === items.length - 1;
      let name = o.f ? e.path : e.name;
      if (colour && e.folder) name = `\x1b[01;34m${name}\x1b[0m`;
      if (o.F && e.folder) name += "/";
      if (o.s || o.h) name = `[${(o.h ? human(e.st.size) : String(e.st.size)).padStart(o.h ? 4 : 11)}]  ${name}`;
      if (e.link !== null) name += " -> " + e.link;
      e.folder ? dirs++ : files++;
      await out((o.i ? "" : lead + (last ? ell : tee)) + name + (e.children === null ? " [error opening dir]" : "") + "\n");
      if (e.children) await print(e.children, lead + (last ? "    " : bar));
    }
  }
  for (const root of args.length ? args : ["."]) {
    let st;
    try { st = fs.statSync(root); } catch { st = null; }
    if (!st?.isDirectory()) { out(`${root}  [error opening dir]\n`); code = 2; continue; }
    out(root + "\n");
    const items = read(root.replace(/(?<!^)\/+$/, ""), 1, []);
    if (items) await print(items, "");
  }
  if (!o.noreport) {
    const d = `${dirs} director${dirs === 1 ? "y" : "ies"}`;
    out(`\n${d}${o.d ? "" : `, ${files} file${files === 1 ? "" : "s"}`}\n`);
  }
  return code;
});
