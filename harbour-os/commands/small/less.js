// Page: harbour-os/commands.md. In a pipe it passes things on. On a terminal it shows a screen at a time.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { inTab } from "../lib/here.js";
import os from "node:os";
import path from "node:path";
import tty from "node:tty";
import { fileURLToPath } from "node:url";
import { run, out, flush, parse, eachFile, chunks, decode, Fail, reason, problem } from "../lib/cli.js";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** How much of its input is kept in a tab, where too much takes the tab down. */
const LIMIT = 64 << 20;

/**
 * In the runtime a program in a pipe has no keyboard: opening /dev/tty gives one that never hears a key. But a program
 * that is started with our output as its input does get the terminal. So what comes through the pipe goes into a file,
 * as it comes, and a second `less` shows that file.
 */
async function throughFile(argv) {
  const file = path.join(os.tmpdir(), `.harbour-less-${process.pid}`);
  const height = Math.max(2, (process.stdout.rows || 24) - 1);
  const gone = () => { for (const f of [file, `${file}.end`]) fs.rmSync(f, { force: true }); };
  let child = null, size = 0, lines = 0, held = [];
  const start = () => {
    fs.writeFileSync(file, Buffer.concat(held), { mode: 0o600 });
    held = null;
    child = spawn(process.execPath, [fileURLToPath(new URL("../../bin/less", import.meta.url)), ...argv, "--", file], { stdio: [1, "inherit", "inherit"], env: { ...process.env, HARBOUR_LESS: file } });
    child.on("exit", (c) => { gone(); process.exit(c ?? 1); });
  };
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => { child?.kill(s); gone(); process.exit(128 + os.constants.signals[s]); });
  for await (const c of chunks("-")) {
    size += c.length;
    if (child) fs.appendFileSync(file, c);
    else {
      held.push(c);
      for (let i = -1; (i = Uint8Array.prototype.indexOf.call(c, 10, i + 1)) >= 0;) lines++;
      // A line can fill several rows, and then a second `less` may find that all of it fits after all.
      if (lines > height || size > height * (process.stdout.columns || 80)) start();
    }
    if (size > LIMIT) break;
  }
  if (!child) { for (const c of held) await out(c); return 0; }
  fs.writeFileSync(`${file}.end`, size > LIMIT ? "cut" : "");
  await new Promise(() => {});
}
/** What such a file gets, until its end. */
async function* growing(file) {
  const fd = fs.openSync(file, "r");
  try {
    for (;;) {
      const over = fs.existsSync(`${file}.end`);
      const b = Buffer.allocUnsafe(65536);
      const n = fs.readSync(fd, b, 0, b.length, null);
      if (n) yield b.subarray(0, n);
      else if (over) { if (fs.readFileSync(`${file}.end`, "utf8")) yield Buffer.from("\n(less: the rest was left out, because it is too much for this computer)\n"); return; }
      else await pause(50);
    }
  } finally { fs.closeSync(fd); }
}

run("less", async (argv) => {
  const { o, opts, args } = parse(argv.filter((a) => !a.startsWith("+")), { short: "RSNXFEiInrMmKqsGJWx:", long: { "RAW-CONTROL-CHARS": "R", "quit-if-one-screen": "F", "no-init": "X", "LINE-NUMBERS": "N", "chop-long-lines": "S" } });
  if (!args.length && process.stdin.isTTY) throw new Fail("Missing filename");
  if (!process.stdout.isTTY) {
    await eachFile(args, async (f) => { for await (const c of chunks(f)) await out(c); });
    return;
  }
  if (inTab && !process.stdin.isTTY && (!args.length || args.every((a) => a === "-"))) return throughFile(opts.flatMap(([k, v]) => (v === true ? [`-${k}`] : [`-${k}${v}`])));

  const width = () => process.stdout.columns || 80, height = () => Math.max(2, (process.stdout.rows || 24) - 1);
  // What has come so far, in lines, and those as they are shown.
  let lines = [], last = "", rows = [], over = false;
  const rowsOf = (line, i) => {
    const s = (o.N ? `${String(i + 1).padStart(7)} ` : "") + line.replace(/\r$/, "").replace(/\t/g, "        ");
    if (s.length <= width() || /\x1b/.test(s)) return [s];
    return o.S ? [s.slice(0, width())] : s.match(new RegExp(`.{1,${width()}}`, "gsu"));
  };
  const add = (text) => {
    const parts = (last + text).split("\n");
    last = parts.pop();
    for (const p of parts) { rows.push(...rowsOf(p, lines.length)); lines.push(p); }
  };
  const source = (async function* () {
    if (process.env.HARBOUR_LESS && args[0] === process.env.HARBOUR_LESS) { yield* growing(args[0]); return; }
    for (const f of args.length ? args : ["-"]) {
      try { yield* chunks(f); } catch (e) { if (!e.code || e.fail) throw e; problem(`${f}: ${reason(e)}`); }
      if (last) yield Buffer.from("\n");
    }
  })();
  let rest = Buffer.alloc(0);
  const more = async () => {
    const { value, done } = await source.next();
    if (done) { over = true; if (rest.length) add(decode(rest)[0]); if (last) add("\n"); return; }
    // Whole lines only, so that no letter is cut in two.
    const all = rest.length ? Buffer.concat([rest, value]) : value;
    const end = Uint8Array.prototype.lastIndexOf.call(all, 10) + 1;
    rest = Buffer.from(all.subarray(end));
    if (end) add(decode(all.subarray(0, end))[0]);
  };
  while (!over && rows.length <= height()) await more();
  if (rows.length <= height()) { for (const l of rows) await out(l + "\n"); return; }

  // The keyboard is standard input, unless that is the thing being read. Then it is /dev/tty.
  let keys = process.stdin.isTTY ? process.stdin : null;
  try {
    if (!keys && !inTab) keys = new tty.ReadStream(fs.openSync("/dev/tty", "r"));
  } catch { /* no terminal to ask */ }
  if (!keys) { for (let i = 0; ; ) { for (; i < rows.length; i++) await out(rows[i] + "\n"); if (over) return; await more(); } }

  let top = 0, typing = null, search = "", busy = false, closed = false;
  const draw = (message) => {
    if (closed) return;
    top = Math.max(0, Math.min(top, rows.length - height()));
    const view = rows.slice(top, top + height());
    out("\x1b[H\x1b[2J" + view.join("\r\n") + "\r\n" + (message ?? (typing !== null ? "/" + typing : over && top + height() >= rows.length ? "\x1b[7m(END)\x1b[0m" : ":")));
    flush();
  };
  /** Reads on until there are `count` rows. A key stops the waiting. */
  let wanted = 0;
  const fill = async (count) => {
    wanted = count;
    if (busy) return;
    busy = true;
    while (!over && !closed && rows.length < wanted) await more();
    busy = false;
  };
  const ahead = () => { fill(top + 3 * height()).then(() => { if (over) draw(); }); };
  const find = async (from, step) => {
    const wait = search;
    for (let i = from; i >= 0; i += step) {
      if (i >= rows.length) {
        if (over || step < 0) break;
        await fill(rows.length + 1000);
        if (closed || search !== wait) return;
        if (i >= rows.length) break;
      }
      if (rows[i].includes(search)) { top = i; return draw(); }
    }
    draw("\x1b[7mPattern not found\x1b[0m");
  };
  keys.setRawMode?.(true);
  out("\x1b[?1049h");
  draw();
  ahead();
  process.stdout.on("resize", () => { rows = lines.flatMap(rowsOf); draw(); });
  await new Promise((done) => {
    keys.on("end", done);
    keys.on("data", async (data) => {
      for (const key of data.toString().match(/\x1b\[[0-9;]*[~A-Za-z]|[^]/g) ?? []) {
        if (typing !== null) {
          if (key === "\r" || key === "\n") { search = typing || search; typing = null; find(top + 1, 1); }
          else if (key === "\x7f") { typing = typing.slice(0, -1); draw(); }
          else if (key === "\x1b" || key === "\x03") { typing = null; draw(); }
          else { typing += key; draw(); }
          continue;
        }
        if (key === "q" || key === "Q" || key === "\x03") return done();
        if (key === "/") { typing = ""; draw(); continue; }
        if (key === "n") { find(top + 1, 1); continue; }
        if (key === "N") { find(top - 1, -1); continue; }
        if ([" ", "f", "\x1b[6~"].includes(key)) top += height();
        else if (["b", "\x1b[5~"].includes(key)) top -= height();
        else if (["j", "\r", "\n", "\x1b[B"].includes(key)) top++;
        else if (["k", "\x1b[A"].includes(key)) top--;
        else if (key === "d") top += height() >> 1;
        else if (key === "u") top -= height() >> 1;
        else if (key === "g") top = 0;
        else if (key === "G") {
          // The end of what has no end is what there is when nothing new comes for a moment, or after a second.
          const until = Date.now() + 1000;
          while (!over && Date.now() < until) { const before = rows.length; await Promise.race([fill(rows.length + 5000), pause(200)]); if (rows.length === before) break; }
          top = rows.length;
        }
        if (!over && top + height() > rows.length) await Promise.race([fill(top + height()), pause(200)]);
        draw();
        ahead();
      }
    });
  });
  closed = true;
  keys.setRawMode?.(false);
  keys.destroy();
  out("\x1b[?1049l");
});
