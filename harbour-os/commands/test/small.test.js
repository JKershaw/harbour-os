// node --test commands/test/*.test.js
import './own-path.cjs';
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { compare, fixtures, OUT } from "./compare.js";
import known from "./known.js";

const groups = fs.readdirSync(new URL("cases/", import.meta.url)).sort();
const lanes = Math.max(4, os.availableParallelism());

describe("side by side with the real ones", { concurrency: true }, () => {
  for (const file of groups) {
    test(file, async () => {
      const queue = [...(await import(`./cases/${file}`)).default];
      const wrong = [];
      await Promise.all(Array.from({ length: lanes }, async () => {
        while (queue.length) {
          const r = await compare(...[].concat(queue.shift()));
          if (r.differs.length && !known[r.line]) wrong.push(`${r.line}  [${r.differs}]\n    real ${JSON.stringify(r.real.stdout.slice(0, 200))} ${r.real.code}\n    ours ${JSON.stringify(r.ours.stdout.slice(0, 200))} ${r.ours.code} ${r.ours.stderr.slice(0, 200)}`);
        }
      }));
      assert.equal(wrong.length, 0, "\n" + wrong.join("\n"));
    });
  }
});

/** Runs one of ours in a fresh copy of the files, as the page says it can be tried. */
function ours(args, { env = {}, input, setup } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-one-"));
  try {
    fixtures(dir);
    setup?.(dir);
    const [name, ...rest] = args;
    const r = spawnSync(process.execPath, [path.join(OUT, "bin", name), ...rest], { cwd: dir, encoding: "utf8", input, timeout: 10000, env: { PATH: `${OUT}/bin:/usr/bin:/bin`, LANG: "C.UTF-8", TZ: "UTC", HOME: dir, ...env } });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

describe("what has no original here", () => {
  test("tree draws folders", () => {
    assert.equal(ours(["tree", "src"]).stdout, "src\n├── README.md\n├── lib\n│\u00a0\u00a0 ├── data.json\n│\u00a0\u00a0 └── util.js\n└── main.js\n\n1 directory, 4 files\n");
    assert.equal(ours(["tree", "-d", "src"]).stdout, "src\n└── lib\n\n1 directory\n");
    assert.equal(ours(["tree", "-a", "-I", "lib|*.md", "--noreport", "src"]).stdout, "src\n├── .hidden\n└── main.js\n");
    assert.equal(ours(["tree", "nothere"]).code, 2);
  });
  test("things that can't work say so by name", () => {
    for (const name of ["make", "gcc", "g++", "sudo"]) {
      const r = ours([name, "x"]);
      assert.equal(r.code, 127);
      assert.match(r.stderr, new RegExp(`^${name.replaceAll("+", "\\+")}: .*doesn't work in Harbour OS`));
    }
  });
  test("open hands a link to the runtime's xdg-open, and says so when there is none", () => {
    const setup = (dir) => {
      fs.mkdirSync(path.join(dir, "rt"));
      fs.writeFileSync(path.join(dir, "rt/xdg-open"), "#!/bin/sh\necho \"runtime got $1\"\n", { mode: 0o755 });
    };
    assert.equal(ours(["open", "http://localhost:3000"], { setup, env: { PATH: `${OUT}/bin:rt` } }).stdout, "runtime got http://localhost:3000\n");
    const none = ours(["xdg-open", "http://localhost:3000"], { env: { PATH: `${OUT}/bin` } });
    assert.equal(none.code, 3);
    assert.equal(none.stdout, "http://localhost:3000\n");
    assert.equal(ours(["open", "nothere"]).code, 2);
  });
  test("lsof finds who is listening", { skip: !fs.existsSync("/proc/net/tcp") }, async () => {
    const net = await import("node:net");
    const server = net.createServer();
    await new Promise((ok) => server.listen(0, ok));
    const port = server.address().port;
    try {
      assert.equal(ours(["lsof", `-ti:${port}`]).stdout, `${process.pid}\n`);
      assert.match(ours(["lsof", "-i", `:${port}`]).stdout, new RegExp(`^COMMAND.*\\n.*\\b${process.pid}\\b.*TCP \\*:${port} \\(LISTEN\\)`));
    } finally { server.close(); }
    assert.equal(ours(["lsof", `-ti:${port}`]).code, 1);
  });
  test("an option that isn't supported is an error, never ignored", () => {
    for (const line of [["diff", "-y", "a.txt", "b.txt"], ["sort", "-R", "a.txt"], ["ls", "-X"], ["tar", "-cjf", "x", "a.txt"], ["rg", "--json", "a"], ["find", ".", "-fprint", "x"], ["df", "-T"], ["date", "-s", "now"]]) {
      const r = ours(line);
      assert.ok(r.code !== 0 && r.code !== null && r.stderr && !r.stdout, line.join(" "));
    }
  });
  test("together they are under 4 MB, and each starts with the shebang", () => {
    let total = 0;
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : (total += fs.statSync(path.join(d, e.name)).size)));
    walk(OUT);
    assert.ok(total < 4e6, String(total));
    for (const name of fs.readdirSync(path.join(OUT, "bin"))) assert.ok(fs.readFileSync(path.join(OUT, "bin", name), "utf8").startsWith("#!"), name);
  });
  test("what the desktop names is where it looks", () => {
    for (const name of ["lib/for-node.cjs", "lib/run-line.cjs", "lib/print-to-file.cjs", "lib/lib/here.js", "ask"]) assert.ok(fs.existsSync(path.join(OUT, name)), name);
    assert.deepEqual(fs.readdirSync(OUT).sort(), ["ask", "bin", "lib"]);
  });
  test("run-line gives our bash a line exactly as it was written", () => {
    const HARBOUR_LINE = encodeURIComponent("printf 'a\\n%s\\n' \"$0 \\\\ é\"\necho \"${HARBOUR_LINE-gone}\"; exit 3");
    const r = spawnSync(process.execPath, [path.join(OUT, "lib/run-line.cjs")], { encoding: "utf8", env: { ...process.env, HARBOUR_LINE } });
    assert.deepEqual([r.stdout, r.status], ["a\nbash \\ é\ngone\n", 3]);
  });
  test("less shows a page at a time, also of a pipe that has no end", { skip: !fs.existsSync("/usr/bin/script") }, async () => {
    const shown = async (line, keys) => {
      const child = spawn("script", ["-qec", `stty rows 10 cols 40; ${line}`, "/dev/null"], { env: { ...process.env, SHELL: path.join(OUT, "bin/bash"), PATH: `${OUT}/bin:${process.env.PATH}` }, stdio: ["pipe", "pipe", "inherit"] });
      let text = "";
      child.stdout.on("data", (d) => { text += d; });
      const pages = [];
      const until = async (ok) => { for (let n = 0; n < 200 && !ok(); n++) await new Promise((r) => setTimeout(r, 50)); };
      await until(() => text.includes(":"));
      for (const key of keys) {
        pages.push(text.split("\x1b[2J").at(-1).split(/\s+/)[0]);
        const size = text.length;
        child.stdin.write(key);
        await until(() => text.length > size || child.exitCode !== null);
        await new Promise((r) => setTimeout(r, 300));
      }
      const code = child.exitCode ?? await Promise.race([new Promise((r) => child.on("exit", r)), new Promise((r) => setTimeout(r, 5000, "still running"))]);
      child.kill();
      return [...pages, code];
    };
    // The computer's own seq: ours is a Node program, and Node puts the terminal back as it was when it ends. On a slow
    // machine that came after less had set it, and then no key reached less. In Harbour OS nothing does that.
    assert.deepEqual(await shown("/usr/bin/seq 500 | less", [" ", "b", "G", "/", "q\x03", "q"]), ["1", "10", "1", "492", "492", "492", 0]);
    assert.deepEqual(await shown("yes | less", [" ", "q"]), ["y", "y", 0]);
    assert.deepEqual(await shown("seq 500 > /tmp/harbour-less-test; less /tmp/harbour-less-test; rm /tmp/harbour-less-test", ["/77\r", "q"]), ["1", "77", 0]);
  });
  test("every command on the page is there", () => {
    const wanted = "awk basename cut date df diff dirname du file find grep rg gzip less ls lsof mktemp open xdg-open printf readlink realpath sed seq sleep stat tar tee test [ time tr tree uname uniq unzip wc whoami xargs yes cat cp mv rm mkdir touch head tail sort echo env which chmod ln base64 sha256sum true false rmdir paste comm nl tac rev timeout watch gunzip".split(" ");
    const have = new Set(fs.readdirSync(path.join(OUT, "bin")));
    assert.deepEqual(wanted.filter((n) => !have.has(n)), []);
  });
});

describe("devices and pipes are left alone", () => {
  test("gzip and sed -i refuse what isn't a regular file", () => {
    const setup = (dir) => { spawnSync("mkfifo", [path.join(dir, "pipe")]); };
    const after = (line) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-pipe-"));
      try {
        setup(dir);
        const r = spawnSync(process.execPath, [path.join(OUT, "bin", line[0]), ...line.slice(1)], { cwd: dir, encoding: "utf8", timeout: 5000 });
        return { code: r.status, pipe: fs.lstatSync(path.join(dir, "pipe")).isFIFO(), left: fs.readdirSync(dir) };
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    };
    for (const line of [["gzip", "pipe"], ["gzip", "-f", "pipe"], ["sed", "-i", "s/a/b/", "pipe"]]) {
      const r = after(line);
      assert.ok(r.code !== 0 && r.code !== null, line.join(" "));
      assert.deepEqual([r.pipe, r.left], [true, ["pipe"]], line.join(" "));
    }
  });
});
