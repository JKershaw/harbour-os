// node --test commands/test/in-the-runtime.test.cjs
// What only goes wrong inside the runtime, tried there with everything `build.js` makes and what the desktop gives every
// program (harbour-os/commands.md). It needs Playwright on the computer, and takes under a minute.
"use strict";
require('./own-path.cjs');
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { test, before, after } = require("node:test");
const { pathToFileURL } = require("node:url");

let tool, container, page, skip = false;
try { require("playwright"); tool = require("../tools/inside.cjs"); } catch { skip = "no Playwright here"; }
const root = path.join(__dirname, "..");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-inside-"));

/** github.com, for a `git` without a network: an empty project, for whoever brings a token. */
const GITHUB = `if (/bin\\/git$/.test(process.argv[1] ?? '')) {
  const line = (s) => (s.length + 4).toString(16).padStart(4, '0') + s;
  globalThis.fetch = async (url, { headers = {} } = {}) => {
    const sent = headers.Authorization ?? headers.authorization;
    if (!sent) return new Response('', { status: 401 });
    require('fs').writeFileSync('/home/me/sent', Buffer.from(sent.slice(6), 'base64'));
    return new Response(line('# service=git-upload-pack\\n') + '0000' + line('0'.repeat(40) + ' capabilities^{}\\0symref=HEAD:refs/heads/main\\n') + '0000', { headers: { 'content-type': 'application/x-git-upload-pack-advertisement' } });
  };
}`;
const files = {
  "github.cjs": GITHUB,
  "ever.js": "for (;;) process.stdout.write('y\\n');\n",
  "waits.js": "require('child_process').execSync('command ls words.txt; command cat words.txt; command jq -n 1; node later.js', { stdio: 'inherit' });\n",
  "bytes.js": "const c = require('child_process'); const b = Buffer.from([255, 0, 254, 10]); require('fs').writeFileSync('b.dat', b); console.log(require('zlib').gunzipSync(c.execSync('gzip -c b.dat')).equals(b), c.execSync('git --version; base64 b.dat | base64 -d').subarray(-4).equals(b));\n",
  "later.js": "require('fs').write(1, Buffer.from('later\\n'), () => {});\n",
  "spoils.js": "require('child_process').spawn('node', ['-e', 'process.stdout.write(Buffer.from([255, 10]))'], { stdio: 'inherit' }).on('exit', (code) => process.exit(code));\n",
  "agent.js": "const c = require('child_process'); const o = { stdio: ['ignore', 'pipe', 'inherit'] }; console.log(String(c.spawnSync('rg', ['-n', 'wörd'], o).stdout) + c.spawnSync('rg', ['-U', '--multiline-dotall', '-c', 'one.*?wörd', '.'], o).stdout + c.spawnSync('rg', ['-c', 'x'], { input: 'x\\nx\\n' }).stdout);\n",
  "words.txt": "one\ntwo wörd\n",
};

/** Runs a line as the desktop does: with `run-line.cjs`, or typed into the runtime's own shell. */
const run = (line, { jsh = false, keys = [], env = {}, ms = 15000 } = {}) => page.evaluate(async ({ line, jsh, keys, env, ms }) => {
  const program = await wc.spawn(jsh ? "jsh" : "node", jsh ? ["-c", ` ${line}`] : ["/home/me/.harbour-os/lib/run-line.cjs"], { env: { ...env, HARBOUR_LINE: jsh ? "" : encodeURIComponent(line) }, terminal: { cols: 80, rows: 10 } });
  let text = "", code = null;
  program.output.pipeTo(new WritableStream({ write(s) { text += s; } })).catch(() => {});
  program.exit.then((c) => { code = c; });
  const until = async (ok) => { for (const from = Date.now(); !ok() && Date.now() - from < ms;) await new Promise((r) => setTimeout(r, 30)); };
  const pages = [], input = keys.length ? program.input.getWriter() : null;
  for (const key of keys) {
    const size = pages.length ? pages.size : 0;
    await until(() => text.length > size);
    await new Promise((r) => setTimeout(r, 400));
    pages.push(text.split("\x1b[2J").at(-1).split(/\s+/)[0]);
    pages.size = text.length;
    await input.write(key);
  }
  await until(() => code !== null);
  if (code === null) program.kill();
  await new Promise((r) => setTimeout(r, 100));
  return { code, text: text.replaceAll("\r", ""), pages: [...pages] };
}, { line, jsh, keys, env: { HOME: "/home/me", ...tool.ENV, ...env }, ms });

before(async () => {
  if (skip) return;
  await (await import(pathToFileURL(path.join(root, "build.js")))).build(out);
  container = await tool.open();
  ({ page } = container);
  await page.evaluate((tree) => window.start(tree), { ".harbour-os": { directory: tool.pack(out) } });
  for (const [name, text] of Object.entries(files)) await page.evaluate(([n, t]) => wc.fs.writeFile(n, t), [name, text]);
}, { timeout: 90000 });
after(async () => { await container?.close(); fs.rmSync(out, { recursive: true, force: true }); });

test("less shows a page at a time of what comes through a pipe", { skip }, async () => {
  for (const jsh of [true, false]) {
    const r = await run("seq 500 | less", { jsh, keys: [" ", "G", "q"] });
    assert.deepEqual([r.pages, r.code], [["1", "10", "492"], 0]);
  }
  assert.deepEqual((await run("yes | less", { keys: [" ", "q"] })).pages, ["y", "y"]);
  assert.equal((await run("seq 3 | less")).text, "1\n2\n3\n");
  const r = await run("git init -q g; cd g; seq 90 > f; git add f; git -c user.name=a -c user.email=b commit -qm x; git show | less", { keys: ["q"] });
  assert.deepEqual([r.pages, r.code], [["commit"], 0]);
});
test("git and rm read what is sent to them", { skip }, async () => {
  const r = await run("git init -q h; cd h; git config user.name a; git config user.email b; git commit --allow-empty -qF - <<'EOF'\none \\n\n\ntwo\nEOF\ngit log --format=%B; echo > x; echo > y; printf 'y\\nn\\n' | rm -i x y 2> /dev/null; ls; echo l | awk 'BEGIN { getline a < \"-\"; print a }'");
  assert.equal(r.text, "one \\n\n\ntwo\n\ny\nl\n");
});
test("git asks the desktop for a token, and for-desktop.js answers", { skip }, async () => {
  const module = fs.readFileSync(path.join(root, "for-desktop.js")).toString("base64");
  for (const token of ["ghp_é", null]) {
    const desk = page.evaluate(async ({ module, token }) => {
      const { isFrom, answer } = await import(`data:text/javascript;base64,${module}`);
      for (let n = 0; n < 300; n++) {
        for (const name of await wc.fs.readdir(".harbour-os/ask")) if (name.endsWith(".req")) {
          const request = await wc.fs.readFile(`.harbour-os/ask/${name}`, "utf-8");
          const from = [await isFrom(request, "word"), await isFrom(request, "other")];
          await wc.fs.writeFile(`.harbour-os/ask/${name.replace(".req", ".ans")}`, await answer(request, token));
          return from;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      return "nobody asked";
    }, { module, token });
    const r = await run("rm -rf p sent; git clone https://github.com/a/p; echo $?; cat sent; ls .harbour-os/ask", { env: { HARBOUR_ASK: "word", NODE_OPTIONS: `${tool.ENV.NODE_OPTIONS} --require /home/me/github.cjs` } });
    assert.deepEqual(await desk, [{ project: "a/p", send: false }, null]);
    if (token) assert.match(r.text, /empty repository\.\n0\nx-access-token:ghp_é$/);
    else assert.match(r.text, /Authentication failed[^]*GITHUB_TOKEN[^]*\n128\n/);
  }
});
test("rg searches the folder when it is given no input, and what is sent when it is", { skip }, async () => {
  const { text } = await run("node agent.js");
  assert.match(text, /^agent\.js:1:.*\nwords\.txt:2:two wörd\n/s);
  assert.match(text, /\.\/words\.txt:1\n[^]*2\n+$/);
});
test("a loop that prints without a pause is stopped by timeout and by kill", { skip }, async () => {
  const r = await run("timeout 1 node ever.js > /dev/null; echo $?; env timeout 1 node ever.js > /dev/null; echo $?; command -p timeout 1 node ever.js | tail -1; node ever.js > /dev/null & sleep 1; kill $!; wait $!; echo $?; sh -c ' ps -ef' | grep -c ever.js", { ms: 25000 });
  assert.equal(r.text, "124\n124\ny\n143\n0\n");
});
test("in a pipe: a program that waits for its child, bytes that aren't text, which come through, and a reader that goes away", { skip }, async () => {
  const words = files["words.txt"];
  assert.equal((await run("node waits.js | cat")).text, `words.txt\n${words}1\nlater\n`);
  assert.equal((await run("node bytes.js")).text.replaceAll(/\x1b\[\d+m/g, ""), "true true\n");
  assert.match((await run("node spoils.js | od -An -tx1; echo ${PIPESTATUS[0]}")).text, /^ *ff 0a\s*\n0\n$/);
  for (const line of ["yes", "env yes", "node ever.js"]) assert.deepEqual([line, (await run(`bash -c "${line}" | head -1`, { jsh: true })).text], [line, "y\n"]);
});
test("letters beyond ASCII come through", { skip }, async () => {
  assert.equal((await run("mkdir -p t/a; echo > t/a/é; tree t | cat")).text, "t\n└── a\n    └── é\n\n1 directory, 1 file\n");
});
