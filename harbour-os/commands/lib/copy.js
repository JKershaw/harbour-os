// Page: harbour-os/commands.md. What cp and mv share.
import fs from "node:fs";
import path from "node:path";
import { Fail, problem, reason, quote, out } from "./cli.js";
import { join, lstat, stat, list, base } from "./files.js";

/** Works out [source, destination] pairs from the arguments, as cp, mv and ln do. */
export function targets(args, o) {
  const into = o.t !== undefined;
  if (!args.length) throw new Fail("missing file operand");
  if (!into && args.length < 2) throw new Fail(`missing destination file operand after ${quote(args[0])}`);
  const dest = into ? o.t : args.at(-1);
  const sources = into ? args : args.slice(0, -1);
  const isDir = !o.T && stat(dest)?.isDirectory();
  if ((into || sources.length > 1 || (!o.T && dest.endsWith("/") && !stat(sources[0])?.isDirectory())) && !isDir) throw new Fail(`target ${quote(dest)}: ${stat(dest) ? "Not a directory" : "No such file or directory"}`);
  return sources.map((s) => [s, isDir ? join(dest, base(s)) : dest]);
}

export async function copy(from, to, how, made = new Set()) {
  const follow = how.follow(made.size);
  const st = follow ? fs.statSync(from) : fs.lstatSync(from);
  const there = lstat(to);
  const real = there?.isSymbolicLink() ? stat(to) : there;
  if (real && real.ino === st.ino && real.dev === st.dev) throw new Fail(`${quote(from)} and ${quote(to)} are the same file`);
  if (st.isDirectory()) {
    if (!how.recursive) return problem(`-r not specified; omitting directory ${quote(from)}`);
    if ((path.resolve(to) + "/").startsWith(path.resolve(from) + "/")) return problem(`cannot copy a directory, ${quote(from)}, into itself, ${quote(to)}`);
    if (real && !real.isDirectory()) return problem(`cannot overwrite non-directory ${quote(to)} with directory ${quote(from)}`);
    if (!real) { fs.mkdirSync(to, { mode: (st.mode & 0o777) | 0o200 }); how.said(from, to); }
    made.add(to);
    for (const n of list(from)) {
      try { await copy(join(from, n), join(to, n), how, made); } catch (e) {
        if (e.fail) problem(e.message); else problem(`cannot copy ${quote(join(from, n))}: ${reason(e)}`);
      }
    }
    if (how.keep) keep(to, st);
    else if (!real) fs.chmodSync(to, st.mode & 0o777 & ~process.umask());
    return;
  }
  if (there) {
    if (real?.isDirectory()) return problem(`cannot overwrite directory ${quote(to)} with non-directory`);
    if (await how.skip(st, there, to)) return;
    if (st.isSymbolicLink() || how.force === "always") fs.unlinkSync(to);
  }
  if (st.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
  else {
    try { fs.writeFileSync(to, fs.readFileSync(from), { mode: st.mode & 0o777 }); } catch (e) {
      if (!how.force || !there) throw e;
      fs.unlinkSync(to); fs.writeFileSync(to, fs.readFileSync(from), { mode: st.mode & 0o777 });
    }
    if (how.keep) keep(to, st);
  }
  how.said(from, to);
}
export function keep(to, st) {
  try { fs.chmodSync(to, st.mode & 0o7777); } catch { /* links and some runtimes */ }
  try { fs.utimesSync(to, st.atime, st.mtime); } catch { /* not every runtime can */ }
}
