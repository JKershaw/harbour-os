// `open` with a stand-in desktop, `wget` beside the real one, and what this computer has no original for.
// For harbour-os/commands.md, "open", `wget` and "The ones we need".
import './own-path.cjs';
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { build } from "../build.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-open-"));
const OUT = path.join(root, "out"), BIN = path.join(OUT, "bin"), ASK = path.join(root, "desk");
await build(OUT);
after(() => fs.rmSync(root, { recursive: true, force: true }));
const env = { ...process.env, PATH: `${BIN}:${process.env.PATH}`, HARBOUR_TMUX_DIR: ASK, PORT: "" };
const run = (name, args, more = {}) => new Promise((done) => {
  const child = spawn(path.join(more.bin ?? BIN, name), args, { cwd: more.cwd ?? root, env: { ...env, ...more.env } });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  if (more.input !== undefined) child.stdin.end(more.input);
  child.on("close", (code) => done({ code, out, err }));
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Answers as the desktop does, and keeps what was asked. */
function desktop(reply = () => ({ ok: true })) {
  const asked = [], folder = path.join(ASK, "ask");
  fs.mkdirSync(folder, { recursive: true });
  const timer = setInterval(() => {
    for (const name of fs.readdirSync(folder)) {
      if (!name.endsWith(".json") || name.endsWith(".answer.json")) continue;
      const request = JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));
      fs.rmSync(path.join(folder, name));
      asked.push(request);
      const answer = path.join(folder, name.replace(/json$/, "answer.json"));
      fs.writeFileSync(`${answer}.tmp`, JSON.stringify(reply(request)));
      fs.renameSync(`${answer}.tmp`, answer);
    }
  }, 20);
  return { asked, close: () => clearInterval(timer) };
}

fs.mkdirSync(path.join(root, "site/sub dir"), { recursive: true });
fs.writeFileSync(path.join(root, "site/it's a page.HTML"), "<link href=s.css>hello");
fs.writeFileSync(path.join(root, "site/s.css"), "b{}");
fs.writeFileSync(path.join(root, "site/pic.svg"), "<svg/>");
fs.writeFileSync(path.join(root, "site/notes.txt"), "n");

test("open: a page gets a window, all else goes to Files, several at once", async () => {
  const desk = desktop();
  const r = await run("open", ["site/it's a page.HTML", "site/pic.svg", "site/notes.txt", "site/sub dir", `file://${root}/site/s.css`]);
  desk.close();
  assert.deepEqual([r.code, r.out, r.err], [0, "", ""]);
  assert.deepEqual(desk.asked.map((a) => [a.do, a.title ?? path.relative(root, a.path), a.front]), [
    ["open", "it's a page.HTML", true], ["open", "pic.svg", true], ["show", "site/notes.txt", undefined], ["show", "site/sub dir", undefined], ["show", "site/s.css", undefined]]);
});

test("open: the line it asks for serves the folder of the page", async () => {
  const desk = desktop();
  await run("open", ["site/it's a page.HTML"]);
  desk.close();
  const server = spawn("/bin/bash", ["-c", `exec ${desk.asked[0].line}`], { cwd: desk.asked[0].folder, env });
  try {
    const port = await new Promise((done) => server.stdout.on("data", (d) => done(/port (\d+)/.exec(d)[1])));
    const get = (p, headers) => fetch(`http://127.0.0.1:${port}${p}`, { headers, redirect: "manual" });
    let res = await get("/");
    assert.equal(res.status, 302);
    res = await get(res.headers.get("location"));
    assert.deepEqual([res.status, res.headers.get("content-type"), await res.text()], [200, "text/html; charset=utf-8", "<link href=s.css>hello"]);
    assert.equal(await (await get("/s.css")).text(), "b{}");
    assert.equal(await (await get("/s.css", { range: "bytes=1-" })).text(), "{}");
    assert.equal((await get("/..%2f..%2fout/bin/open")).status, 404);
    assert.equal((await get("/nothing")).status, 404);
  } finally { server.kill(); }
});

test("open: no such file is 2, a refusal and no desktop are 1", async () => {
  let r = await run("open", ["nothing.html"]);
  assert.deepEqual([r.code, r.out], [2, ""]);
  assert.match(r.err, /nothing\.html: No such file/);
  const desk = desktop(() => ({ ok: false, why: "Not now." }));
  r = await run("xdg-open", ["site/notes.txt"]);
  desk.close();
  assert.deepEqual([r.code, r.err.includes("Not now.")], [1, true]);
  const from = Date.now();
  r = await run("open", ["site/notes.txt"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /no desktop here/);
  assert.ok(Date.now() - from > 4900 && Date.now() - from < 9000);
});

test("open: a link goes to the runtime's xdg-open", async () => {
  const theirs = path.join(root, "theirs");
  fs.mkdirSync(theirs, { recursive: true });
  fs.writeFileSync(path.join(theirs, "xdg-open"), `#!/bin/sh\necho "$@" > ${root}/link\n`, { mode: 0o755 });
  const r = await run("open", ["https://example.com/?a=1&b=2"], { env: { PATH: `${BIN}:${theirs}:${process.env.PATH}` } });
  assert.deepEqual([r.code, fs.readFileSync(path.join(root, "link"), "utf8")], [0, "https://example.com/?a=1&b=2\n"]);
});

test("wget fetches what the real one fetches", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/moved") { res.writeHead(302, { location: "/file.txt" }); return res.end(); }
    if (req.url === "/none") { res.writeHead(404); return res.end("no"); }
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const all = req.method === "POST" ? `POST ${body} ${req.headers["content-type"]}` : `0123456789 ${req.headers["x-a"] ?? ""}`;
      const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
      if (from >= all.length) { res.writeHead(416); return res.end(); }
      res.writeHead(from ? 206 : 200, { "content-length": all.length - from, ...(from && { "content-range": `bytes ${from}-${all.length - 1}/${all.length}` }) });
      res.end(all.slice(from));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${server.address().port}`;
  const lines = [["-q", "-O", "-", `${at}/file.txt`], ["-q", `${at}/moved`], ["-q", `${at}/?q=1`], ["-q", "-P", "in/deep", `${at}/file.txt`], ["-qO", "x", "--header", "X-A: yes", `${at}/file.txt`],
    ["-q", "--post-data", "a=1", "-O-", `${at}/p`], ["-q", "-t", "1", "-T", "5", `${at}/none`], ["-q", "-c", `${at}/part`], ["-q", `${at}/file.txt`, `${at}/file.txt`], ["-q", "http://127.0.0.1:1/x"], ["-q", "--nonsense", at]];
  const results = [];
  for (const bin of [BIN, "/usr/bin"]) {
    if (!fs.existsSync(path.join(bin, "wget"))) break;
    const seen = [];
    for (const [i, args] of lines.entries()) {
      const cwd = path.join(root, `wget-${results.length}-${i}`);
      fs.mkdirSync(cwd);
      fs.writeFileSync(path.join(cwd, "part"), "0123");
      const r = await run("wget", args, { bin, cwd, env: { no_proxy: "*", http_proxy: "", https_proxy: "", HTTP_PROXY: "" } });
      const files = fs.readdirSync(cwd, { recursive: true }).sort().map((f) => (fs.statSync(path.join(cwd, f)).isFile() ? `${f}=${fs.readFileSync(path.join(cwd, f))}` : f));
      seen.push({ args: args.join(" ").replaceAll(at, ""), code: r.code, out: r.out, files });
    }
    results.push(seen);
  }
  server.close();
  assert.deepEqual(results[0].map((x) => x.code), [0, 0, 0, 0, 0, 0, 8, 0, 0, 4, 2]);
  if (results[1]) assert.deepEqual(results[0], results[1]);
});

test("xxd and uuidgen, which this computer may not have", async () => {
  fs.writeFileSync(path.join(root, "x.bin"), Buffer.from("Hello, world!\n\x00\x01\x02"));
  assert.equal((await run("xxd", ["x.bin"])).out, "00000000: 4865 6c6c 6f2c 2077 6f72 6c64 210a 0001  Hello, world!...\n00000010: 02                                       .\n");
  assert.equal((await run("xxd", ["-p", "x.bin"])).out, "48656c6c6f2c20776f726c64210a000102\n");
  assert.equal((await run("xxd", ["-l", "4", "-s", "7", "x.bin"])).out, "00000007: 776f 726c                                worl\n");
  assert.equal((await run("xxd", ["-r", "-p"], { input: "68690a" })).out, "hi\n");
  assert.match((await run("uuidgen", [])).out, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\n$/);
});

/** In some sandboxes /proc counts the processes of another namespace, so nothing found there can be trusted. */
function foreignProc() {
  try { return fs.readlinkSync("/proc/self") !== String(process.pid) && "/proc here is another namespace's"; } catch { return "there is no /proc"; }
}

test("pgrep says what the real one says, and pkill ends what it finds", { skip: (!fs.existsSync("/usr/bin/pgrep") && "there is no pgrep here") || foreignProc() }, async () => {
  const sleeper = spawn("sleep", ["29.5137"]);
  const ended = new Promise((r) => sleeper.on("close", (code, signal) => r(signal)));
  await pause(100);
  for (const args of [["-x", "sleep"], ["-l", "sleep"], ["-c", "sleep"], ["-d,", "sleep"], ["nothing-of-that-name"]]) {
    const real = spawnSync("/usr/bin/pgrep", args, { encoding: "utf8" });
    const ours = await run("pgrep", args);
    assert.deepEqual([ours.out, ours.code], [real.stdout, real.status], args.join(" "));
  }
  assert.equal((await run("pkill", ["-f", "^sleep 29\\.5137$"])).code, 0);
  assert.equal(await ended, "SIGTERM");
});
