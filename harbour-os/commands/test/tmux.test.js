// harbour-os/commands.md, "tmux". The commands as built, with a stand-in for the desktop that answers the five requests
// as the page says and gives each window a real terminal, through `script`.
import './own-path.cjs';
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "../build.js";

const linux = process.platform === "linux" && fs.existsSync("/usr/bin/script");
const top = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-tmux-"));
const OUT = path.join(top, "out"), ROOT = path.join(top, "root"), work = path.join(top, "work dir's");
const env = {
  ...process.env, GITHUB_TOKEN: undefined, HOME: top, HARBOUR_TMUX_DIR: ROOT, DISPLAY: ":0", SHELL: `${OUT}/bin/bash`,
  PATH: `${OUT}/bin:${process.env.PATH}`, NODE_OPTIONS: `--require ${OUT}/lib/for-node.cjs`,
};
delete env.TMUX;
delete env.HARBOUR_TMUX_SERVER;

const windows = new Map();
const requests = [];
let number = 0, watching;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function open({ line, title }) {
  const program = `p${++number}`;
  const child = spawn("script", ["-qfec", `exec "${process.execPath}" "${OUT}/lib/run-line.cjs"`, "/dev/null"], {
    env: { PATH: env.PATH, HOME: top, SHELL: "/bin/sh", NODE_OPTIONS: env.NODE_OPTIONS, HARBOUR_ASK: "windows-word", HARBOUR_LINE: encodeURIComponent(line), TERM: "xterm-256color" },
    cwd: top, detached: true,
  });
  const window = { child, title, line, text: "", printed: Date.now(), code: null };
  child.stdout.on("data", (b) => { window.text += b; window.printed = Date.now(); });
  window.ended = new Promise((r) => child.on("close", (code) => { window.code = code; r(); }));
  windows.set(program, window);
  return program;
}
async function answer(request) {
  requests.push(request);
  if (request.do === "open") return { ok: true, program: open(request) };
  const window = windows.get(request.program);
  if (request.do === "stand") return { ok: true, programs: Object.fromEntries([...windows].map(([id, w]) => [id, { front: false, printed: w.printed }])) };
  if (!window) return { ok: false, why: "There is no such window." };
  // As if somebody had typed it: into the terminal that `script` made.
  if (request.do === "type") { window.child.stdin.write(request.text); return { ok: true }; }
  if (request.do === "screen") return { ok: true, text: window.text.replace(/\x1b\[[0-9;?]*[a-zA-Z]|\r/g, "") };
  if (window.code === null) process.kill(-window.child.pid, "SIGTERM");
  await window.ended;
  windows.delete(request.program);
  return { ok: true };
}
function desktop() {
  const folder = path.join(ROOT, "ask");
  fs.mkdirSync(folder, { recursive: true });
  return setInterval(() => {
    for (const name of fs.readdirSync(folder).filter((n) => n.endsWith(".json") && !n.endsWith(".answer.json"))) {
      const file = path.join(folder, name);
      const request = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.rmSync(file);
      answer(request).then((a) => {
        const to = file.replace(/\.json$/, ".answer.json");
        fs.writeFileSync(`${to}.new`, JSON.stringify(a));
        fs.renameSync(`${to}.new`, to);
      });
    }
  }, 100);
}

function run(args, { cwd = work, extra = {} } = {}) {
  return new Promise((done) => {
    const child = spawn(`${OUT}/bin/tmux`, args, { cwd, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (b) => { out += b; });
    child.stderr.on("data", (b) => { err += b; });
    child.on("close", (code) => done({ code, out, err }));
  });
}
const ok = async (args, how) => {
  const r = await run(args, how);
  assert.equal(r.code, 0, `${args.join(" ")}: ${r.err}`);
  return r.out;
};
async function until(what, ms = 10000) {
  for (const from = Date.now(); Date.now() - from < ms; await pause(50)) if (await what()) return;
  assert.fail("it didn't happen");
}
const screen = (name) => ok(["capture-pane", "-p", "-t", `=${name}`]);
const shows = (name, pattern) => until(async () => pattern.test(await screen(name)));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

before(async () => {
  if (!linux) return;
  await build(OUT);
  fs.mkdirSync(work);
  watching = desktop();
}, { timeout: 90000 });
after(() => {
  clearInterval(watching);
  for (const w of windows.values()) if (w.code === null) process.kill(-w.child.pid, "SIGKILL");
  fs.rmSync(top, { recursive: true, force: true });
});
const skip = !linux && "needs Linux and `script`";

test("a session starts in the folder, with the environment and a terminal of whoever asked", { skip }, async () => {
  fs.writeFileSync(path.join(work, "tell.js"), "require('fs').writeFileSync('parent', String(process.ppid)); console.log([process.cwd(), process.env.MINE, process.env.DISPLAY, process.env.HARBOUR_ASK, !!process.stdin.isTTY, !!process.stdout.isTTY, process.argv.slice(2).join('|')].join(' ~ ')); setTimeout(() => {}, 60000);");
  await ok(["new-session", "-d", "-s", "one", "-c", work, "node", "tell.js", "a b", "$HOME", "c\\d"], { cwd: top, extra: { MINE: "secret value\nsecond line", HARBOUR_ASK: "askers-word" } });
  await shows("one", /c\\d/);
  assert.equal(await screen("one"), `${work} ~ secret value\nsecond line ~ :0 ~ windows-word ~ true ~ true ~ a b|$HOME|c\\d\n`);
  const request = requests.find((r) => r.do === "open");
  assert.equal(request.title, "one");
  assert.doesNotMatch(JSON.stringify(request), /secret value|tell\.js|work dir/);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, "start")), []);
});

test("one word goes to bash", { skip }, async () => {
  await ok(["new", "-ds", "line", "printf '%s\\n' \"$PWD\" | tr a-z A-Z; sleep 60"]);
  await shows("line", /WORK DIR'S/);
});

test("has, ls, lsp and formats", { skip }, async () => {
  for (const t of ["one", "=one", "on", "one:0.0"]) await ok(["has-session", "-t", t]);
  assert.deepEqual(await run(["has", "-t", "=on"]), { code: 1, out: "", err: "can't find session: on\n" });
  assert.match((await run(["new", "-d", "-s", "one", "sleep", "5"])).err, /duplicate session: one/);
  assert.match(await ok(["ls"]), /^line: 1 windows \(created \w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}\)\none: 1 windows/);
  const out = await ok(["list-sessions", "-F", "#{session_name} #{session_attached} #{session_windows} #{pane_id} #{pane_pid} #{window_activity} #{session_created}"]);
  const [, pid, activity, created] = /^one 0 1 %\d+ (\d+) (\d+) (\d+)$/m.exec(out);
  assert.ok(alive(Number(pid)) && Math.abs(activity - created) < 60);
  // The program is its child.
  assert.equal(fs.readFileSync(path.join(work, "parent"), "utf8"), pid);
  const id = /^one \d \d (%\d+)/m.exec(out)[1];
  assert.equal(await ok(["lsp", "-t", id, "-F", "#{pane_id}"]), `${id}\n`);
  assert.match((await run(["ls", "-F", "#{pane_title}"])).err, /unknown format: #\{pane_title\}/);
});

test("each server has its own sessions", { skip }, async () => {
  assert.match((await run(["-L", "other", "ls"])).err, /no server running on \/tmp\/tmux-\d+\/other$/m);
  await ok(["-L", "other", "new", "-d", "-s", "one", "sleep", "60"]);
  assert.match(await ok(["-L", "other", "ls"]), /^one:/);
  await ok(["-L", "other", "kill-server"]);
  assert.equal((await run(["-L", "other", "has", "-t", "one"])).code, 1);
  await ok(["has", "-t", "=one"]);
});

test("send-keys types into a program, raw or not, and into bash", { skip }, async () => {
  fs.writeFileSync(path.join(work, "asks.js"), "const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout }); rl.question('name? ', (n) => { console.log('hello ' + n); setTimeout(() => {}, 60000); });");
  await ok(["new", "-d", "-s", "raw", "node", "asks.js"]);
  await ok(["send-keys", "-t", "raw", "Ada Lovelacx", "BSpace", "e", "Enter"]);
  await shows("raw", /hello Ada Lovelace/);
  await ok(["new", "-d", "-s", "cooked", "echo ready; read first; sleep 1; read second; echo \"got $first and $second\"; sleep 60"]);
  await ok(["send", "-t", "cooked", "-l", "Enter"]);
  await ok(["send", "-t", "cooked", "Enter"]);
  await ok(["send", "-t", "cooked", "two words", "C-m"]);
  await shows("cooked", /got Enter and two words/);
});

test("send-keys reaches what isn't Node, through the desktop", { skip }, async () => {
  await ok(["new", "-d", "-s", "sh", "/usr/bin/tr", "a-z", "A-Z"]);
  requests.length = 0;
  await ok(["send-keys", "-t", "sh", "yes", "Enter"]);
  await shows("sh", /YES/);
  assert.deepEqual(requests.filter((r) => r.do === "type").map((r) => r.text), ["yes\r"]);
  await ok(["kill-session", "-t", "sh"]);
});

test("send-keys knows the page's keys, and types everything else as it is", { skip }, async () => {
  await ok(["new", "-d", "-s", "keys", "sleep", "60"]);
  const typed = async (...words) => {
    requests.length = 0;
    await ok(["send-keys", "-t", "keys", ...words]);
    return requests.filter((r) => r.do === "type").map((r) => r.text).join("");
  };
  assert.equal(await typed("Enter", "Escape", "Tab", "BTab", "Space", "BSpace", "Up", "Down", "Left", "Right", "C-a", "C-Z"), "\r\x1b\t\x1b[Z \x7f\x1b[A\x1b[B\x1b[D\x1b[C\x01\x1a");
  for (const word of ["Home", "F1", "PageUp", "M-x", "S-Tab", "^C", "C-Space", "C-1", "constructor"]) assert.equal(await typed(word), word);
  assert.equal(await typed("-l", "Enter", "C-c"), "EnterC-c");
  await ok(["kill-session", "-t", "keys"]);
});

test("C-c stops what reads nothing", { skip }, async () => {
  await ok(["new", "-d", "-s", "server", "trap 'echo caught; exit 0' INT; echo up; sleep 60"]);
  await shows("server", /up/);
  await ok(["send-keys", "-t", "server", "C-c"]);
  await until(async () => (await run(["has", "-t", "=server"])).code === 1);
});

test("a session ends when its program does, and its window stays", { skip }, async () => {
  const before = windows.size;
  await ok(["new", "-d", "-s", "short", "echo done"]);
  await until(async () => (await run(["has", "-t", "=short"])).code === 1);
  assert.equal(windows.size, before + 1);
  await ok(["new", "-d", "-s", "missing", "/nowhere/at-all", "x"]);
  await until(() => [...windows.values()].some((w) => /at-all: command not found/.test(w.text)));
});

test("kill-session ends all of it with SIGHUP and closes the window", { skip }, async () => {
  fs.writeFileSync(path.join(work, "tree.js"), `const fs = require('fs'), { spawn } = require('child_process');
    const deaf = spawn('node', ['-e', "process.on('SIGHUP', () => require('fs').appendFileSync('heard', 'h')); setInterval(() => {}, 1000)"], { stdio: 'ignore', detached: true });
    process.on('SIGHUP', () => { fs.appendFileSync('heard', 'H'); process.exit(3); });
    setTimeout(() => fs.writeFileSync('pids', process.pid + ' ' + deaf.pid), 1000); setInterval(() => {}, 1000);`);
  await ok(["new", "-d", "-s", "tree", "node", "tree.js"]);
  await until(() => fs.existsSync(path.join(work, "pids")));
  const pids = fs.readFileSync(path.join(work, "pids"), "utf8").split(" ").map(Number);
  const count = windows.size;
  // What a program started is found in the list of processes. A test may not be allowed to see the computer's, so
  // `tmux` is given this one.
  fs.writeFileSync(path.join(top, "table.cjs"), `const fs = require('fs'); const rows = new Map(${JSON.stringify([[pids[0], 1], [pids[1], pids[0]]])});
    const { readdirSync, readFileSync } = fs;
    fs.readdirSync = (p, o) => (p === '/proc' ? [...rows.keys()].map(String) : readdirSync(p, o));
    fs.readFileSync = (p, o) => { const m = /^\\/proc\\/(\\d+)\\/stat$/.exec(p); return m ? m[1] + ' (x) S ' + rows.get(Number(m[1])) : readFileSync(p, o); };
    require('module').syncBuiltinESMExports();`);
  await ok(["kill-session", "-t", "tree"], { extra: { NODE_OPTIONS: `${env.NODE_OPTIONS} --require ${top}/table.cjs` } });
  assert.deepEqual(pids.map(alive), [false, false]);
  assert.equal([...fs.readFileSync(path.join(work, "heard"), "utf8")].sort().join(""), "Hh");
  assert.equal(windows.size, count - 1);
  assert.match((await run(["kill-session", "-t", "tree"])).err, /can't find session: tree/);
});

test("a session goes on without whoever opened it, and can end itself", { skip }, async () => {
  await ok(["new", "-d", "-s", "self", "sleep 1; tmux kill-session -t self"]);
  await until(async () => (await run(["has", "-t", "=self"])).code === 1, 15000);
  await until(() => ![...windows.values()].some((w) => w.title === "self"));
});

test("what a window can't do is said, and kill-server ends the rest", { skip }, async () => {
  for (const args of [["attach-session"], ["a", "-t", "one"], ["new-session"], [], ["split-window"]]) assert.match((await run(args)).err, /each session here is a window on the desktop/);
  assert.equal(await ok(["-V"]), "tmux 3.4\n");
  await ok(["kill-server"]);
  for (const args of [["ls"], ["has", "-t", "one"], ["kill-server"]]) {
    const r = await run(args);
    assert.deepEqual([r.code, r.err.replace(/\d+/, "N")], [1, "no server running on /tmp/tmux-N/default\n"]);
  }
});

test("without a desktop it says so after 5 seconds", { skip, timeout: 30000 }, async () => {
  clearInterval(watching);
  const from = Date.now();
  const r = await run(["new", "-d", "-s", "alone", "sleep", "5"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /there is no desktop here/);
  assert.ok(Date.now() - from >= 5000 && Date.now() - from < 8000);
  assert.equal((await run(["has", "-t", "alone"])).code, 1);
  assert.deepEqual([fs.readdirSync(path.join(ROOT, "ask")), fs.readdirSync(path.join(ROOT, "start"))], [[], []]);
  watching = desktop();
});
