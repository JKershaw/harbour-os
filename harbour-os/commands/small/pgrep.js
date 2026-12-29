// Page: harbour-os/commands.md. pgrep and pkill: the processes from /proc, or else from `ps -ef`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run, out, note, Fail } from "../lib/cli.js";
import { userName } from "../lib/files.js";

const name = path.basename(process.argv[1] ?? "") === "pkill" ? "pkill" : "pgrep";

/** Where our commands are. Node runs each, and on another computer it would be a program with that name. */
const BIN = (() => { try { return path.dirname(fs.realpathSync(process.argv[1])); } catch { return null; } })();
function named(p) {
  const m = /^(?:\S*\/)?node (?:--\S+ )*(\S+)( .*)?$/s.exec(p.line);
  if (!m || path.dirname(m[1]) !== BIN) return p;
  const own = path.basename(m[1]);
  return { ...p, name: own.slice(0, 15), line: own + (m[2] ?? "") };
}

function processes() {
  const list = [];
  try {
    for (const d of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(d)) continue;
      try {
        const stat = fs.readFileSync(`/proc/${d}/stat`, "utf8");
        const comm = stat.slice(stat.indexOf("(") + 1, stat.lastIndexOf(")"));
        const after = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        const line = fs.readFileSync(`/proc/${d}/cmdline`, "utf8").split("\0").filter((x, i, a) => i < a.length - 1 || x).join(" ");
        list.push({ pid: Number(d), ppid: Number(after[1]), state: after[0], start: Number(after[19]), name: comm, line: line || comm, user: userName(fs.statSync(`/proc/${d}`).uid) });
      } catch { /* it ended */ }
    }
    if (list.some((p) => p.pid === process.pid)) return list.map(named);
  } catch { /* ps, then */ }
  const ps = spawnSync("ps", ["-ef"], { encoding: "utf8", timeout: 5000 });
  const lines = (ps.status === 0 ? ps.stdout : "").split("\n").filter((l) => l.trim());
  const head = (lines[0] ?? "").trim().split(/\s+/);
  const at = (...names) => head.findIndex((h) => names.includes(h.toUpperCase()));
  const pid = at("PID"), ppid = at("PPID"), cmd = at("CMD", "COMMAND"), user = at("UID", "USER");
  if (pid < 0 || cmd < 0) throw new Fail("this computer doesn't say which programs are running", 3);
  return lines.slice(1).map((l, i) => {
    const w = l.trim().split(/\s+/), line = w.slice(cmd).join(" ");
    return { pid: Number(w[pid]), ppid: Number(w[ppid]), start: i, name: path.basename(line.split(" ")[0]).slice(0, 15), line, user: w[user] };
  }).map(named);
}

run(name, (argv) => {
  const o = {}, patterns = [];
  let signal = "SIGTERM";
  const flags = { f: "full", l: "list", a: "all", x: "exact", i: "ignore", n: "newest", o: "oldest", v: "inverse", c: "count", e: "echo" };
  const longs = { full: "full", "list-name": "list", "list-full": "all", exact: "exact", "ignore-case": "ignore", newest: "newest", oldest: "oldest", inverse: "inverse", count: "count", echo: "echo", parent: "parent", euid: "user", uid: "user", delimiter: "delim", signal: "signal" };
  const signalOf = (s) => {
    const n = /^\d+$/.test(s) ? Number(s) : null;
    if (n === 0) return 0;
    const found = Object.entries(os.constants.signals).find(([k, v]) => v === n || k === s.toUpperCase() || k === "SIG" + s.toUpperCase());
    return found?.[0];
  };
  const set = (key, value) => {
    if (key === "signal") { signal = signalOf(value); if (signal === undefined) throw new Fail(`Unknown signal "${value}".`, 2); }
    else o[key] = value;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { patterns.push(...argv.slice(i + 1)); break; }
    if (a[0] !== "-" || a.length < 2) { patterns.push(a); continue; }
    if (name === "pkill" && /^-([A-Z][A-Z0-9]+|\d+)$/.test(a) && signalOf(a.slice(1)) !== undefined) { signal = signalOf(a.slice(1)); continue; }
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      const key = longs[k];
      if (!key) throw new Fail(`unrecognized option '${a}'`, 2);
      set(key, ["parent", "user", "delim", "signal"].includes(key) ? v ?? argv[++i] : true);
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const c = a[j], value = { P: "parent", u: "user", U: "user", d: "delim" }[c];
      if (value) { set(value, a.slice(j + 1) || argv[++i]); break; }
      if (!flags[c] || (c === "e" && name !== "pkill")) throw new Fail(`invalid option -- '${c}'`, 2);
      set(flags[c], true);
    }
  }
  if (patterns.length > 1) throw new Fail("only one pattern can be provided", 2);
  if (!patterns.length && o.parent === undefined && o.user === undefined) throw new Fail("no matching criteria specified", 2);
  let re = null;
  if (patterns.length) try { re = new RegExp(o.exact ? `^(?:${patterns[0]})$` : patterns[0], o.ignore ? "i" : ""); } catch { throw new Fail(`invalid regular expression: ${patterns[0]}`, 2); }
  if (re && !o.full && patterns[0].length > 15) note(`pattern that searches for process name longer than 15 characters will result in zero matches\nTry \`${name} -f' option to match against the complete command line.`);
  const parents = o.parent?.split(",").map(Number), users = o.user?.split(",").map((u) => (/^\d+$/.test(u) ? userName(Number(u)) : u));
  let found = processes().filter((p) => p.pid !== process.pid && p.state !== "Z"
    && (!parents || parents.includes(p.ppid)) && (!users || users.includes(p.user))
    && (!!(o.inverse) !== (!re || re.test(o.full ? p.line : p.name))));
  found.sort((a, b) => a.pid - b.pid);
  if ((o.newest || o.oldest) && found.length) found = [found.reduce((a, b) => ((o.newest ? b.start >= a.start : b.start < a.start) ? b : a))];
  if (name === "pgrep") {
    if (o.count) out(`${found.length}\n`);
    else if (found.length) out(found.map((p) => (o.all ? `${p.pid} ${p.line}` : o.list ? `${p.pid} ${p.name}` : String(p.pid))).join(o.delim ?? "\n") + "\n");
    return found.length ? 0 : 1;
  }
  let done = 0;
  for (const p of found) {
    try { process.kill(p.pid, signal); done++; if (o.echo) out(`${p.name} killed (pid ${p.pid})\n`); }
    catch (e) { if (e.code !== "ESRCH") note(`killing pid ${p.pid} failed: ${e.code === "EPERM" ? "Operation not permitted" : e.message}`); }
  }
  if (o.count) out(`${found.length}\n`);
  return done ? 0 : 1;
}, { failure: 3 });
