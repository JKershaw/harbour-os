// Page: harbour-os/commands.md, "tmux" and "`tmux` asking for a window". Each session is a window on the desktop.
//
// `new-session` asks the desktop to open a window with a line of ours. That line is `tmux --harbour-pane FILE`: the
// holder, which is `#{pane_pid}`. It starts the program on the window's own terminal and stays as long as it runs.
// What was given to `tmux` is in FILE, so that it goes past the desktop.
//
// A server is a folder, and a session a folder in it: `meta.json` from whoever made it and `pane.json` from the holder.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, out, parse, note, exit, reason, Fail } from "../lib/cli.js";
import { ROOT, ask, readJson, writeWhole, remove } from "../lib/desktop.js";
import { inTab } from "../lib/here.js";

const BIN = fileURLToPath(new URL("../../bin/tmux", import.meta.url));
const RUN_LINE = fileURLToPath(new URL("../run-line.cjs", import.meta.url));
const VERSION = "3.4";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const WINDOWS = "each session here is a window on the desktop";

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// ---- processes ----

/** Every process and its parent: Linux says in /proc, and elsewhere `ps -ef` does. */
function processes() {
  const rows = [];
  try {
    for (const d of fs.readdirSync("/proc")) {
      if (!/^\d+$/.test(d)) continue;
      try { const t = fs.readFileSync(`/proc/${d}/stat`, "latin1"); rows.push([Number(d), Number(t.slice(t.lastIndexOf(")") + 2).split(" ")[1])]); } catch { /* it ended */ }
    }
  } catch { /* ps, then */ }
  if (!rows.some(([pid]) => pid === process.pid)) {
    for (const l of String(spawnSync("ps", ["-ef"], { timeout: 2000 }).stdout ?? "").split("\n").slice(1)) rows.push(l.trim().split(/\s+/).slice(1, 3).map(Number));
  }
  return rows;
}
/** A program and all it started. */
function family(pid) {
  const rows = processes();
  const all = new Set([pid]);
  for (let size = 0; size !== all.size;) { size = all.size; for (const [p, parent] of rows) if (all.has(parent)) all.add(p); }
  return [...all];
}
/** Those of a session whose parent has ended, so that only what they were given still says whose they are. Linux only. */
function orphans(dir) {
  const mark = `HARBOUR_TMUX_PANE=${dir}`;
  let names = [];
  try { names = fs.readdirSync("/proc"); } catch { /* none can be found, then */ }
  return names.filter((d) => {
    try { return /^\d+$/.test(d) && fs.readFileSync(`/proc/${d}/environ`, "utf8").split("\0").includes(mark); } catch { return false; }
  }).map(Number);
}
function signal(pids, name) {
  for (const pid of pids) try { process.kill(pid, name); } catch { /* it ended */ }
}
async function gone(pids, ms) {
  for (const until = Date.now() + ms; pids.some(alive);) {
    if (Date.now() > until) return false;
    await pause(20);
  }
  return true;
}

// ---- the desktop ----

async function must(request) {
  const answer = await ask(request);
  if (!answer.ok) throw new Fail(answer.why || "the desktop couldn't do that");
  return answer;
}

// ---- servers and sessions ----

function serverOf({ L, S }) {
  const uid = process.getuid?.() ?? 0;
  if (S) return { key: `S-${path.resolve(S)}`, path: path.resolve(S) };
  if (L) return { key: `L-${L}`, path: `/tmp/tmux-${uid}/${L}` };
  // Inside a session, `tmux` speaks to the server that the session is on.
  const mine = process.env.HARBOUR_TMUX_SERVER;
  if (mine) try { const server = JSON.parse(mine); if (server.key && server.path) return server; } catch { /* the usual one, then */ }
  return { key: "L-default", path: `/tmp/tmux-${uid}/default` };
}
const folderOf = (server) => path.join(ROOT, "servers", encodeURIComponent(server.key));
const sessionFolder = (server, name) => path.join(folderOf(server), `s-${encodeURIComponent(name)}`);

/** The session in a folder, or null. One whose holder has ended without saying so is cleared away. */
function sessionIn(dir) {
  const meta = readJson(path.join(dir, "meta.json"));
  const pane = readJson(path.join(dir, "pane.json"));
  if (pane) {
    if (alive(pane.pid)) return { ...meta, pid: pane.pid, child: pane.child, dir };
    if (pane.child && alive(pane.child)) signal(family(pane.child), "SIGHUP");
    remove(dir);
  } else if (meta && !alive(meta.by)) remove(dir);
  return null;
}
function sessions(server) {
  let names = [];
  try { names = fs.readdirSync(folderOf(server)).filter((n) => n.startsWith("s-")); } catch { /* no server */ }
  return names.map((n) => sessionIn(path.join(folderOf(server), n))).filter(Boolean).sort((a, b) => (a.name < b.name ? -1 : 1));
}
function running(server) {
  const all = sessions(server);
  if (!all.length) throw new Fail(`no server running on ${server.path}`);
  return all;
}
/** The session that `-t` names, or the newest without one. */
function target(server, t) {
  const all = running(server);
  const newest = () => all.reduce((a, b) => (b.id > a.id ? b : a));
  const wanted = (t ?? "").split(":")[0];
  if (!wanted) return newest();
  const exact = wanted.startsWith("=");
  const name = exact ? wanted.slice(1) : wanted;
  let found = all.filter((s) => s.name === name);
  if (!found.length && !exact) found = /^%\d+$/.test(name) ? all.filter((s) => `%${s.id}` === name) : all.filter((s) => s.name.startsWith(name));
  if (found.length !== 1) throw new Fail(`can't find session: ${name}`);
  return found[0];
}

// ---- formats ----

const KNOWN = ["session_name", "session_created", "session_attached", "session_windows", "window_activity", "pane_id", "pane_pid"];
async function formatted(format, list) {
  for (const [whole, key] of format.matchAll(/##|#\{([^}]*)\}?|#./g)) {
    if (whole !== "##" && !(whole.endsWith("}") && KNOWN.includes(key))) throw new Fail(`unknown format: ${whole}`);
  }
  const stand = /#\{(session_attached|window_activity)\}/.test(format) ? (await must({ do: "stand" })).programs : {};
  return list.map((s) => {
    const window = stand[s.program];
    const values = {
      session_name: s.name, session_created: s.created, session_attached: window?.front ? 1 : 0, session_windows: 1,
      window_activity: window ? Math.floor(window.printed / 1000) : s.created, pane_id: `%${s.id}`, pane_pid: s.pid,
    };
    return format.replace(/##|#\{([^}]*)\}/g, (whole, key) => (whole === "##" ? "#" : String(values[key])));
  });
}
/** As `ctime` writes a time. */
function when(seconds) {
  const [day, month, date, year, time] = new Date(seconds * 1000).toString().split(" ");
  return `${day} ${month} ${String(Number(date)).padStart(2)} ${time} ${year}`;
}

// ---- making and ending ----

function nextId(server) {
  const ids = path.join(folderOf(server), "ids");
  fs.mkdirSync(ids, { recursive: true });
  for (let n = fs.readdirSync(ids).length; ; n++) {
    try { fs.mkdirSync(path.join(ids, String(n))); return n; } catch (e) { if (e.code !== "EEXIST") throw e; }
  }
}

async function newSession(server, argv) {
  const { o, args } = parse(argv, { short: "ds:c:x:y:n:", stopAtOperand: true, code: 1 });
  if (!o.d) throw new Fail(`${WINDOWS}, so a session can't be shown inside this terminal. Start it with -d`);
  for (const k of ["x", "y", "n"]) if (o[k] !== undefined) note(`tmux: -${k} is ignored: ${WINDOWS}`);
  if (!args.length) args.push(process.env.SHELL || "bash", "-i");
  const cwd = path.resolve(o.c ?? ".");
  try { if (!fs.statSync(cwd).isDirectory()) throw Object.assign(new Error(), { code: "ENOTDIR" }); } catch (e) { throw new Fail(`${o.c}: ${reason(e)}`); }

  fs.mkdirSync(folderOf(server), { recursive: true, mode: 0o700 });
  const id = nextId(server);
  let name = o.s?.replace(/[.:]/g, "_");
  if (name === "") throw new Fail("invalid session: ");
  if (name === undefined) for (let n = id; ; n++) {
    const taken = sessionFolder(server, String(n));
    sessionIn(taken); // clears away one that is over
    if (!fs.existsSync(taken)) { name = String(n); break; }
  }
  const dir = sessionFolder(server, name);
  // Making the folder takes the name, so that two can't have it.
  for (let again = false; ; again = true) {
    try { fs.mkdirSync(dir); break; } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (again || sessionIn(dir) || fs.existsSync(dir)) throw new Fail(`duplicate session: ${name}`);
    }
  }
  const meta = { name, id, created: Math.floor(Date.now() / 1000), by: process.pid };
  const starts = path.join(ROOT, "start");
  fs.mkdirSync(starts, { recursive: true, mode: 0o700 });
  const file = path.join(starts, `${process.pid}-${randomBytes(6).toString("hex")}`);
  let program = null, started = false;
  try {
    writeWhole(path.join(dir, "meta.json"), JSON.stringify(meta));
    writeWhole(file, JSON.stringify({ argv: args, cwd, env: process.env, dir, id, server }));
    const quoted = (s) => `'${s.replace(/'/g, "'\\''")}'`;
    const folder = fs.existsSync("/home/me") ? "/home/me" : os.homedir();
    ({ program } = await must({ do: "open", line: `${quoted(BIN)} --harbour-pane ${quoted(file)}`, folder, title: name }));
    // The session may have ended already, and its folder with it.
    if (readJson(path.join(dir, "meta.json"))?.id === id) try { writeWhole(path.join(dir, "meta.json"), JSON.stringify({ ...meta, program })); } catch { /* it ended just now */ }
    // A phone can take a minute to start a program.
    for (const until = Date.now() + 90000; !fs.existsSync(`${file}.alive`);) {
      if (Date.now() > until) throw new Fail("the window was opened, but the program didn't start");
      await pause(20);
    }
    started = true;
  } finally {
    if (!started) {
      remove(dir);
      if (program !== null) await ask({ do: "close", program }).catch(() => {});
    }
    remove(file); remove(`${file}.alive`);
  }
  return 0;
}

/** Whether this `tmux` was started in the session. */
const inside = (session) => process.env.HARBOUR_TMUX_PANE === session.dir;

async function kill(session) {
  // The holder then ends as if all were well, so that nobody takes it for a crash.
  try { fs.writeFileSync(path.join(session.dir, "closing"), ""); } catch { /* it is ending */ }
  // Called from inside the session, this is ended with it. So somebody outside does the rest. The session may be over
  // by the time that one looks, so it is told all about it.
  if (inside(session)) {
    const env = { ...process.env };
    delete env.HARBOUR_TMUX_PANE;
    spawn(process.execPath, [BIN, "--harbour-end", JSON.stringify(session)], { detached: true, stdio: "ignore", env }).unref();
    return;
  }
  // The holder knows its program, also where processes can't be listed.
  const all = [...new Set([...family(session.pid), ...(session.child ? family(session.child) : []), ...orphans(session.dir)])].filter((p) => p !== session.pid && p !== process.pid);
  signal(all, "SIGHUP");
  if (!(await gone(all, 5000))) { signal(all.filter(alive), "SIGKILL"); await gone(all, 2000); }
  if (!(await gone([session.pid], 2000))) { signal([session.pid], "SIGKILL"); await gone([session.pid], 2000); }
  if (session.program !== undefined) {
    const answer = await ask({ do: "close", program: session.program });
    // One that somebody has closed already is as good as closed.
    if (!answer.ok && (await must({ do: "stand" })).programs[session.program]) throw new Fail(answer.why || "its window couldn't be closed");
  }
  if (readJson(path.join(session.dir, "meta.json"))?.id === session.id) remove(session.dir);
}

// ---- typing ----

/** The keys that `send-keys` knows by name, and what each sends. */
const KEYS = {
  enter: "\r", escape: "\x1b", tab: "\t", btab: "\x1b[Z", space: " ", bspace: "\x7f",
  up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", left: "\x1b[D",
};
/** What a key sends, or the word itself if it is no key's name. */
function key(word) {
  const lower = word.toLowerCase();
  if (Object.hasOwn(KEYS, lower)) return KEYS[lower];
  const held = /^c-([a-z])$/.exec(lower);
  return held ? String.fromCharCode(held[1].charCodeAt(0) & 31) : word;
}

// ---- the holder ----

async function hold(file) {
  let spec;
  try { spec = JSON.parse(fs.readFileSync(file, "utf8")); } catch { note("there is no session to start here any more"); return exit(1); }
  remove(file);
  const { argv, cwd, dir, id, server } = spec;
  const env = { ...spec.env, PWD: cwd };
  for (const k of ["COLUMNS", "LINES", "OLDPWD", "HARBOUR_LINE", "HARBOUR_LESS", "HARBOUR_DETACHED", "HARBOUR_TEXT"]) delete env[k];
  // What belongs to this terminal and not to the one that asked.
  env.TERM = process.env.TERM && process.env.TERM !== "dumb" ? process.env.TERM : env.TERM && env.TERM !== "dumb" ? env.TERM : "xterm-256color";
  if (process.env.HARBOUR_ASK) env.HARBOUR_ASK = process.env.HARBOUR_ASK;
  env.HARBOUR_TMUX_PANE = dir;
  env.HARBOUR_TMUX_SERVER = JSON.stringify(server);

  let child = null, over = false;
  const end = (code) => {
    if (over) return;
    over = true;
    if (fs.existsSync(path.join(dir, "closing"))) code = 0;
    if (readJson(path.join(dir, "meta.json"))?.id === id) remove(dir);
    exit(code);
  };
  // Ctrl+C at the terminal is the program's business.
  process.on("SIGINT", () => {});
  for (const name of ["SIGHUP", "SIGTERM"]) process.on(name, async () => {
    if (!child?.pid) return end(128 + os.constants.signals[name]);
    const all = family(child.pid);
    // In the runtime a signal to stop has reached everything already, and a second one would end a `process.once`.
    if (!inTab) signal(all, name);
    if (!(await gone(all, 5000))) signal(all.filter(alive), "SIGKILL");
  });

  const spoke = () => { try { fs.writeFileSync(`${file}.alive`, ""); } catch { /* nobody waits any more */ } };
  const failed = (e) => { note(`${argv[0]}: ${e.code === "ENOENT" ? "command not found" : reason(e)}`); spoke(); end(e.code === "ENOENT" ? 127 : 126); };
  const pane = (pid) => { try { writeWhole(path.join(dir, "pane.json"), JSON.stringify({ pid: process.pid, child: pid })); } catch { /* the session was given up */ } };
  if (!fs.existsSync(dir)) { note("the session was given up before it started"); return exit(1); }
  pane(null);
  try {
    child = argv.length === 1
      ? spawn(process.execPath, [RUN_LINE], { cwd, env: { ...env, HARBOUR_LINE: encodeURIComponent(argv[0]) }, stdio: "inherit" })
      : spawn(argv[0], argv.slice(1), { cwd, env, stdio: "inherit" });
  } catch (e) { return failed(e); }
  child.on("error", failed);
  child.on("exit", (code, name) => end(code ?? 128 + (os.constants.signals[name] ?? 0)));
  child.on("spawn", () => { pane(child.pid); spoke(); });
}

// ---- the commands ----

const NAMES = { new: "new-session", has: "has-session", ls: "list-sessions", lsp: "list-panes", capturep: "capture-pane", send: "send-keys" };
const NEEDS_TERMINALS = ["attach-session", "attach", "a", "at", "split-window", "splitw", "new-window", "neww", "join-pane", "joinp", "break-pane", "breakp", "switch-client", "switchc", "select-pane", "selectp", "select-window", "selectw", "swap-pane", "swapp", "display-popup", "popup"];

const COMMANDS = {
  "new-session": newSession,
  async "has-session"(server, argv) {
    const { o } = only(argv, "t:");
    target(server, o.t);
  },
  async "list-sessions"(server, argv) {
    const { o } = only(argv, "F:");
    const all = running(server);
    if (o.F !== undefined) { for (const line of await formatted(o.F, all)) out(`${line}\n`); return; }
    const stand = (await must({ do: "stand" })).programs;
    for (const s of all) out(`${s.name}: 1 windows (created ${when(s.created)})${stand[s.program]?.front ? " (attached)" : ""}\n`);
  },
  async "list-panes"(server, argv) {
    const { o } = only(argv, "F:t:as");
    const all = o.a ? running(server) : [target(server, o.t)];
    if (o.F !== undefined) { for (const line of await formatted(o.F, all)) out(`${line}\n`); return; }
    // The size of a window is the desktop's to know, so it isn't made up.
    for (const s of all) out(`${o.a ? `${s.name}:0.0` : o.s ? "0.0" : "0"}: %${s.id} (active)\n`);
  },
  async "capture-pane"(server, argv) {
    const { o } = only(argv, "pt:");
    if (!o.p) throw new Fail("capture-pane is only supported with -p: there are no paste buffers");
    const { text } = await must({ do: "screen", program: target(server, o.t).program });
    out(text.endsWith("\n") || !text ? text : `${text}\n`);
  },
  async "send-keys"(server, argv) {
    const { o, args } = parse(argv, { short: "lt:", stopAtOperand: true });
    const session = target(server, o.t);
    const text = args.map((a) => (o.l ? a : key(a))).join("");
    if (text) await must({ do: "type", program: session.program, text });
  },
  async "kill-session"(server, argv) {
    const { o } = only(argv, "t:");
    await kill(target(server, o.t));
  },
  async "kill-server"(server, argv) {
    only(argv, "");
    const all = running(server);
    // The one that this is called from comes last.
    const mine = (s) => (inside(s) ? 1 : 0);
    for (const s of all.sort((a, b) => mine(a) - mine(b))) await kill(s);
  },
};
function only(argv, short) {
  const parsed = parse(argv, { short, stopAtOperand: true });
  if (parsed.args.length) throw new Fail(`too many arguments: ${parsed.args[0]}`);
  return parsed;
}

async function main(argv) {
  const global = {};
  let i = 0;
  for (; i < argv.length && argv[i].startsWith("-") && argv[i].length > 1; i++) {
    const letter = argv[i][1];
    if (argv[i] === "-V") { out(`tmux ${VERSION}\n`); return 0; }
    if ("LSf".includes(letter)) {
      const value = argv[i].slice(2) || argv[++i];
      if (value === undefined) throw new Fail(`option requires an argument -- '${letter}'`);
      if (letter === "f" && value !== "/dev/null") note("tmux: -f is ignored: there is nothing here to set");
      global[letter] = value;
    } else if (argv[i] !== "-u" && argv[i] !== "-2") throw new Fail(`invalid or unsupported option '${argv[i]}'`);
  }
  const server = serverOf(global);
  // As in the original, ";" by itself stands between two commands.
  const lines = [[]];
  for (const a of argv.slice(i)) if (a === ";") lines.push([]); else lines.at(-1).push(a);
  if (lines.length === 1 && !lines[0].length) lines[0].push("new-session");
  for (const [word, ...rest] of lines.filter((l) => l.length)) {
    if (NEEDS_TERMINALS.includes(word)) throw new Fail(`${word} can't be done: ${WINDOWS}, with one terminal of its own`);
    const name = NAMES[word] ?? word;
    if (!Object.hasOwn(COMMANDS, name)) throw new Fail(`unknown command: ${word} (Harbour's tmux can't do it)`);
    await COMMANDS[name](server, rest);
  }
  return 0;
}

if (process.argv[2] === "--harbour-pane") hold(process.argv[3]);
else if (process.argv[2] === "--harbour-end") run("tmux", () => kill(JSON.parse(process.argv[3])).then(() => 0), { bare: true });
else run("tmux", main, { bare: true });
