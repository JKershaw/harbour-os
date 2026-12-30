// `curl`, side by side with the original against a server of our own: the same exit code, output, words after
// `curl: (N)`, and the same request at the server.
import './own-path.cjs';
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFile } from "node:child_process";
import { OUT } from "./compare.js";

const REAL = "/usr/bin/curl";
let seen = [], counts = new Map();
const server = http.createServer((q, s) => {
  const parts = [];
  q.on("data", (d) => parts.push(d));
  q.on("end", () => {
    const body = Buffer.concat(parts);
    const [route] = q.url.split("?");
    seen.push({ method: q.method, url: q.url, headers: q.rawHeaders.join("|"), body: body.toString("latin1") });
    const go = (status, Location) => { s.writeHead(status, { Location }); s.end("moved"); };
    if (route === "/never") return;
    if (route === "/slow") { s.writeHead(200, { "content-length": 10 }); return s.write("abc"); }
    if (route === "/short") { s.writeHead(200, { "content-length": 10 }); s.write("abc"); return setTimeout(() => s.socket.destroy(), 50); }
    if (route === "/empty") return s.socket.destroy();
    if (route === "/301" || route === "/302" || route === "/303" || route === "/307" || route === "/308") return go(Number(route.slice(1)), "e?n=1");
    if (route === "/loop") return go(302, "/loop");
    if (route === "/away") return go(302, `http://localhost:${server.address().port}/e`);
    if (route === "/cookie") { s.writeHead(302, { Location: "/e", "set-cookie": ["k=1; Path=/", "other=2; Domain=example.org"] }); return s.end(); }
    if (route === "/404") { s.writeHead(404); return s.end("nf\n"); }
    if (route === "/503") { s.writeHead(503); return s.end("busy\n"); }
    if (route === "/once") { const n = (counts.get(q.url) ?? 0) + 1; counts.set(q.url, n); if (n === 1) { s.writeHead(503); return s.end("busy\n"); } return s.end("fine\n"); }
    if (route === "/gz" || route === "/br") { s.writeHead(200, { "content-encoding": route === "/gz" ? "gzip" : "br" }); return s.end((route === "/gz" ? zlib.gzipSync : zlib.brotliCompressSync)("x".repeat(1000))); }
    if (route === "/bytes") return s.end(Buffer.from([0, 1, 255, 254, 10, 13, 0]));
    if (route === "/zero") return s.end();
    s.setHeader("Content-Type", "text/plain; charset=utf-8");
    s.setHeader("X-Twice", ["a", "b\"c"]);
    s.end(`${q.method} ${q.url}\n`);
  });
});
let U, port;
before(async () => { await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); port = server.address().port; U = `http://127.0.0.1:${port}`; });
after(() => { server.closeAllConnections(); server.close(); });

const home = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-curl-"));
  fs.writeFileSync(path.join(dir, "a.json"), '{"k":1}\n');
  fs.writeFileSync(path.join(dir, "h.txt"), "X-One: 1\r\nX-Two: two words\n\n");
  fs.writeFileSync(path.join(dir, "jar"), "127.0.0.1\tFALSE\t/\tFALSE\t0\tj\t1\nexample.org\tTRUE\t/\tFALSE\t0\tno\t2\n");
  fs.writeFileSync(path.join(dir, "big.bin"), Buffer.alloc(3 << 20, 7));
  return dir;
};
function run(program, args, dir, input = "in put\nx&y\n") {
  return new Promise((done) => {
    const child = execFile(program, args, { cwd: dir, encoding: "buffer", maxBuffer: 1 << 26, timeout: 20000, env: { PATH: "/usr/bin:/bin", HOME: dir, LANG: "C.UTF-8", NODE_PATH: "" } }, (e, stdout, stderr) => done({ code: e ? e.code ?? e.signal : 0, stdout: stdout.toString("latin1"), stderr: stderr.toString("latin1") }));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
/** What may differ: times, made-up boundaries, and which decoders there are. */
const tidy = (s) => s.replace(/^date: .*$/gim, "Date: D").replace(/"date":\["[^"]*"\]/g, "D").replace(/-{24}[A-Za-z0-9]{16,22}/g, "BOUNDARY")
  .replace(/Content-Length\|\d+(?=\|Content-Type\|multipart)/g, "Content-Length|N").replace(/after \d+ (ms|milliseconds)/g, "after N $1").replace(/\|Expect\|100-continue/g, "");
/** Ours and the original, each with its own folder: what they gave, and what the server got. */
async function both(line, input) {
  const results = [];
  for (const ours of [false, true]) {
    const dir = home();
    seen = []; counts = new Map();
    const args = line.map((a) => a.replaceAll("{U}", U).replaceAll("{P}", String(port)));
    const r = await run(ours ? process.execPath : REAL, ours ? [path.join(OUT, "bin/curl"), ...args] : args, dir, input);
    const files = fs.readdirSync(dir).sort().filter((f) => !["a.json", "h.txt", "jar", "big.bin"].includes(f)).map((f) => [f, tidy(fs.readFileSync(path.join(dir, f), "latin1"))]);
    fs.rmSync(dir, { recursive: true, force: true });
    results.push({ code: r.code, stdout: tidy(r.stdout), said: tidy(r.stderr.split("\n").filter((l) => /^curl: \(\d+\)/.test(l)).join("\n")), files, server: seen.map((q) => ({ ...q, headers: tidy(q.headers), body: tidy(q.body) })) });
  }
  return results;
}

const LINES = [
  ["-s", "{U}/"], ["-s", "127.0.0.1:{P}/x"], ["-s", "{U}"], ["-s", "{U}/bytes"], ["-s", "{U}/a/./b/../c?q=1#f"], ["-s", "{U}/é?q=é&p=%2f%C3"], ["-s", "http://u:p%40@127.0.0.1:{P}/"],
  ["-s", "-X", "DELETE", "{U}/"], ["-sXPOST", "{U}/"], ["-s", "-X", "PATCH", "-d", "a=1", "{U}/"],
  ["-s", "-H", "X-A: 1", "-H", "X-A: 2", "-H", "Accept: text/x", "-H", "User-Agent:", "-H", "Empty;", "-H", "nocolon", "-H", "Host: other", "{U}/"],
  ["-s", "-H", "@h.txt", "{U}/"], ["-s", "-H", "@-", "{U}/"], ["-s", "-H", "X-U: é", "{U}/"],
  ["-s", "-A", "agent", "-e", "http://ref/", "-u", "me:pw", "-b", "c=1; d=2", "{U}/"], ["-s", "-A", "", "-b", "c=1", "-b", "d=2", "{U}/"], ["-s", "-b", "jar", "{U}/"], ["-s", "-b", "nothere", "{U}/"],
  ["-s", "-d", "a=1", "-d", "b=2", "{U}/"], ["-s", "-d", "@a.json", "{U}/"], ["-s", "-d", "@-", "{U}/"], ["-s", "--data-binary", "@-", "{U}/"], ["-s", "--data-binary", "@a.json", "{U}/"], ["-s", "--data-raw", "@a.json", "{U}/"],
  ["-s", "--data-urlencode", "=a b", "--data-urlencode", "c d+&é*~", "--data-urlencode", "n=v w", "--data-urlencode", "@-", "{U}/"], ["-s", "--data-urlencode", "n@a.json", "{U}/"],
  ["-s", "--json", "{\"a\":1}", "{U}/"], ["-s", "--json", "[1", "--json", ",2]", "-H", "Accept: x/y", "{U}/"], ["-s", "--json", "@-", "{U}/"],
  ["-s", "-G", "-d", "a=1", "--data-urlencode", "q=x y", "{U}/?z=1"], ["-s", "-G", "-d", "a=1", "{U}"],
  ["-s", "-T", "a.json", "{U}/up"], ["-s", "-T", "a.json", "{U}/dir/"], ["-s", "-T", "-", "{U}/up"], ["-s", "-T", "big.bin", "{U}/up", "-o", "/dev/null"], ["-s", "-d", "@big.bin", "{U}/up", "-o", "/dev/null"],
  ["-s", "-F", "a=b c", "-F", "f=@a.json", "-F", "g=<a.json", "-F", "h=@a.json;type=x/y;filename=z", "-F", "i=1;type=t/u", "-F", "j=a;b", "-F", "k=\"q;type=z\"", "{U}/"], ["-s", "-F", "f=@-", "{U}/"],
  ["-s", "-i", "{U}/"], ["-s", "-I", "{U}/"], ["-s", "-G", "-I", "-d", "x=1", "{U}/"], ["-s", "-D", "-", "{U}/"], ["-s", "-D", "heads", "-o", "body", "{U}/"], ["-s", "-i", "-D", "-", "{U}/"],
  ["-s", "-o", "one", "{U}/a", "{U}/b"], ["-s", "-o", "one", "-o", "two", "{U}/a", "{U}/b"], ["-s", "-O", "{U}/name.txt?x=1"], ["-sS", "-O", "{U}/"], ["-s", "-o", "z", "{U}/zero"], ["-s", "-o", "-", "{U}/"],
  ["-sS", "-o", "/nodir/x", "{U}/"],
  ["-s", "-w", "\\n%{http_code} %{content_type} %{size_download} %{url_effective} [%{redirect_url}] %{num_redirects}\\t|%%|%|\\q\\n", "{U}/"],
  ["-s", "-w", "%{header_json}", "{U}/"], ["-s", "-w", "@-", "{U}/"], ["-s", "-w", "%{url_effective}\\n", "127.0.0.1:{P}"],
  ["-sS", "-w", "%{http_code} %{header_json}\\n", "http://127.0.0.1:1/"],
  ["-s", "-L", "-i", "{U}/302"], ["-s", "-L", "-D", "heads", "-d", "x", "{U}/301"], ["-s", "-L", "-d", "x", "{U}/302"], ["-s", "-L", "-d", "x", "{U}/303"], ["-s", "-L", "-d", "x", "{U}/307"], ["-s", "-L", "-d", "x", "{U}/308"],
  ["-s", "-L", "-X", "PUT", "-d", "x", "{U}/303"], ["-s", "-L", "-X", "POST", "{U}/302"], ["-s", "-L", "-T", "a.json", "{U}/302"], ["-s", "-L", "-T", "a.json", "{U}/303"],
  ["-s", "-L", "-H", "Authorization: z", "-H", "Cookie: h=1", "-u", "a:b", "{U}/away"], ["-s", "-L", "-u", "a:b", "-b", "s=1", "{U}/away"], ["-s", "-L", "-b", "jar", "{U}/cookie"], ["-s", "-L", "{U}/cookie"],
  ["-s", "{U}/302", "-w", " %{redirect_url} %{num_redirects}"], ["-sSL", "--max-redirs", "2", "-w", "%{http_code} %{num_redirects} %{redirect_url}", "{U}/loop"], ["-sSL", "--max-redirs", "0", "{U}/302"],
  ["-s", "{U}/404"], ["-sS", "-f", "{U}/404", "-w", "%{http_code} %{size_download}"], ["-sS", "-f", "-i", "{U}/404"], ["-f", "-s", "-o", "body", "{U}/404"], ["-sS", "--fail-with-body", "{U}/404"],
  ["-s", "--compressed", "{U}/gz", "-w", " %{size_download}"], ["-s", "--compressed", "{U}/br"], ["-s", "{U}/gz"],
  ["-sS", "-m", "1", "{U}/slow"], ["-sS", "-m", "0.5", "{U}/never"], ["-sS", "--connect-timeout", "5", "{U}/"], ["-sS", "{U}/short"], ["-sS", "{U}/empty", "-w", "%{http_code}"],
  ["-s", "--retry", "1", "--retry-delay", "1", "{U}/once"], ["-s", "-f", "--retry", "1", "{U}/once"], ["-sS", "-f", "--retry", "1", "--retry-delay", "1", "{U}/503"], ["-sS", "-m", "0.3", "--retry", "1", "{U}/never"],
  ["-sS", "http://127.0.0.1:1/"], ["-sS", "http://nosuch.invalid/"], ["-sS", "http://a b/"], ["-sS", "http://h:99999/"], ["-sS", "http://"], ["-sS", "http://[::1"], ["-sS", "foo://x"],
  ["http://127.0.0.1:1/"], ["-s", "http://127.0.0.1:1/"], ["-sS", "http://127.0.0.1:1/", "{U}/"], ["-sS", "{U}/", "http://127.0.0.1:1/"],
  ["-sS", "-d", "@nothere", "{U}/"], ["-sS", "-H", "@nothere", "{U}/"], ["-sS", "-T", "nothere", "{U}/"], ["-sS"], ["--zzz"], ["--dat=1", "{U}"], ["-sS", "--max-time=1", "{U}"], ["-sS", "-I", "-d", "x", "{U}/"], ["-sSm"],
  ["-s", "-d", "a=1", "--json", "{}", "{U}/"], ["-s", "--json", "{}", "-d", "b=2", "{U}/"], ["-s", "-G", "--json", "q=1", "{U}/"], ["-s", "-L", "-H", "Host: mine", "{U}/away"],
  ["-sIL", "{U}/302"], ["-s", "-L", "-F", "a=1", "{U}/302"], ["-s", "-L", "-F", "a=1", "{U}/307"], ["-s", "-D", "heads", "-L", "{U}/302"], ["-sS", "-f", "-L", "{U}/302"],
  ["-s", "--compressed", "{U}/zero"], ["-s", "-d", "", "{U}/"], ["-s", "-H", "Content-Type: a/b", "-d", "x", "{U}/"], ["-s", "--data-urlencode", "a@-", "{U}/"], ["-s", "{U}?a=1"],
  ["-s", "-T", "a.json", "127.0.0.1:{P}"], ["-s", "-T", "a.json", "{U}/d/?q=1"], ["-s", "-w", "%{http_code}\\n", "{U}/", "{U}/404"], ["-s", "-G", "-d", "a=1", "{U}/a", "{U}/b"],
  ["-s", "-L", "-d", "x", "-o", "body", "-w", "%{num_redirects} %{url_effective} %{size_download}", "{U}/302"],
  ["-fsSL", "-q", "{U}/302"], ["-sS", "--url", "{U}/"], ["-sNv", "{U}/"],
];

describe("curl, side by side with the original", { skip: !fs.existsSync(REAL) && "no curl to compare with" }, () => {
  for (const line of LINES) test(line.join(" "), async () => {
    const [real, ours] = await both(line);
    assert.deepEqual(ours, real);
  });
});

describe("curl, what differs on purpose or can't be compared", () => {
  const curl = (args, options = {}) => { const dir = home(); if (options.rc) fs.writeFileSync(path.join(dir, ".curlrc"), options.rc); return run(process.execPath, [...(options.node ?? []), path.join(OUT, "bin/curl"), ...args], dir).finally(() => fs.rmSync(dir, { recursive: true, force: true })); };
  test("what it doesn't know is refused, and nothing is sent", async () => {
    for (const [args, name] of [[["-k"], "-k"], [["-sk"], "-k"], [["--insecure"], "--insecure"], [["-w", "%{time_connect}"], "%{time_connect}"]]) {
      seen = [];
      const r = await curl([...args, U]);
      assert.equal(r.code, 2);
      assert.ok(r.stderr.startsWith(`curl: option ${name}: is unknown\n`), r.stderr);
      assert.equal(seen.length, 0);
    }
  });
  test("an address the original would make several of is refused", async () => {
    for (const address of [`${U}/[1-3]`, `${U}/{a,b}`]) assert.equal((await curl(["-s", address])).code, 3);
  });
  test(".curlrc is read, unless -q comes first", async () => {
    const rc = '# mine\nuser-agent = "from rc"\n-s\n';
    seen = [];
    await curl([U], { rc });
    await curl(["-q", "-s", U], { rc });
    assert.match(seen[0].headers, /User-Agent\|from rc/);
    assert.match(seen[1].headers, /User-Agent\|curl\//);
    const r = await curl([U], { rc: "insecure\n" });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /^curl: option --insecure: is unknown \(line 1 of /);
  });
  test("time_total, and -V", async () => {
    assert.match((await curl(["-s", "-o", "/dev/null", "-w", "%{time_total}", U])).stdout, /^\d+\.\d{6}$/);
    assert.match((await curl(["-V"])).stdout, /^curl \d+\.\d+\.\d+ /);
    assert.match((await curl(["--version"])).stdout, /^curl \d+\.\d+\.\d+ /);
  });
  test("--unix-socket goes through the socket", async (t) => {
    const socket = path.join(os.tmpdir(), `hc-${process.pid}.sock`);
    const other = http.createServer((q, s) => s.end(`${q.headers.host} ${q.url}`));
    const refused = await new Promise((ok) => other.once("error", ok).listen(socket, () => ok(null)));
    if (refused?.code === "EPERM") return t.skip("this computer doesn't allow sockets in the file system");
    assert.equal(refused, null);
    try {
      assert.equal((await curl(["-s", "--unix-socket", socket, "http://name/path?x=1"])).stdout, "name /path?x=1");
    } finally { other.close(); }
    const r = await curl(["-sS", "--unix-socket", "/nothere.sock", "http://name/"]);
    assert.equal(r.code, 7);
  });
  test("a reader that goes away ends it with 23, as the original", async () => {
    const other = http.createServer((q, s) => { s.on("error", () => {}); const more = () => { while (!s.destroyed && s.write("line\n".repeat(1000))); if (!s.destroyed) s.once("drain", more); }; more(); });
    await new Promise((ok) => other.listen(0, "127.0.0.1", ok));
    try {
      for (const program of [REAL, `${process.execPath} ${path.join(OUT, "bin/curl")}`]) {
        const r = await run("/bin/bash", ["-c", `${program} -sS 127.0.0.1:${other.address().port} | head -1; echo "\${PIPESTATUS[0]}"`], os.tmpdir());
        assert.equal(r.stdout, "line\n23\n", program);
        assert.match(r.stderr, /^curl: \(23\) /);
      }
    } finally { other.closeAllConnections(); other.close(); }
  });
  test("what comes is printed as it comes", async () => {
    const other = http.createServer((q, s) => { s.write("first\n"); });
    await new Promise((ok) => other.listen(0, "127.0.0.1", ok));
    try {
      const child = execFile(process.execPath, [path.join(OUT, "bin/curl"), "-sN", `127.0.0.1:${other.address().port}`]);
      const got = await new Promise((ok) => child.stdout.once("data", ok));
      assert.equal(String(got), "first\n");
      child.kill();
    } finally { other.closeAllConnections(); other.close(); }
  });
  test("inside the runtime, a site that can't be reached ends with 7 and says that the browser didn't let it", async () => {
    const pretend = new URL("for-node/pretend-runtime.cjs", import.meta.url).pathname;
    const r = await curl(["-sS", "http://nosuch.invalid/"], { node: ["-r", pretend] });
    assert.equal(r.code, 7);
    assert.match(r.stderr, /^curl: \(7\) .*browser didn't let it reach/);
    assert.equal((await curl(["-sS", "http://127.0.0.1:1/"], { node: ["-r", pretend] })).stderr.includes("browser"), false);
  });
});
