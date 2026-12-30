// The lines of test/endless/lines.js inside the runtime: those that end, then Ctrl+C and closing the window
// for those that don't. After each, nothing may be left running. It needs Playwright on the computer.
//
// With a number of times, each line is run that often, in a new tab each time, and the failures are counted. What a
// line prints is compared with what this computer's bash prints, where that is the same twice.
//
//   node test/inside-endless.cjs [text that the line has] [times]
require('./own-path.cjs');
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");
const tool = require("../tools/inside.cjs");

const root = path.join(__dirname, "..");
const load = (file) => import(pathToFileURL(path.join(root, file)));

/** What the real commands print for a line, or null when that isn't always the same. */
function real(line, files) {
  const once = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-real-"));
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text, { mode: 0o755 });
    // Some have no end with the real commands (see endless.test.js), so `timeout` stops them, and all they started
    const r = spawnSync("timeout", ["-s", "KILL", "2", "bash", "-c", line], { cwd: dir, encoding: "utf8" });
    fs.rmSync(dir, { recursive: true, force: true });
    return r.stdout.slice(0, 200);
  };
  const first = once();
  return first && once() === first ? first : null;
}

(async () => {
  const times = Number(process.argv[3] ?? 1);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-endless-"));
  await (await load("build.js")).build(out);
  const { default: lines, files, more, never } = await load("test/endless/lines.js");
  const wanted = (line) => line.includes(process.argv[2] ?? "");
  const cases = [
    ...[...lines, ...more].filter(wanted).map((line) => ({ line, how: "ends" })),
    ...["ctrlc", "close"].flatMap((how) => never.filter(wanted).map((line) => ({ line, how }))),
  ];
  let container = null, page;
  const close = async () => { await container?.close(); container = null; };
  const open = async () => {
    container = await tool.open();
    ({ page } = container);
    await page.evaluate((tree) => window.start(tree), { ".harbour-os": { directory: tool.pack(out) } });
    for (const [name, text] of Object.entries(files)) await page.evaluate(([n, t]) => wc.fs.writeFile(n, t), [name, text]);
    await page.evaluate((names) => window.run("node", ["-e", "const f=require('fs');for(const n of process.argv.slice(1))f.chmodSync(n,0o755)", ...names], {}), ["forever.sh"]);
  };
  const within = (ms, what) => { let t; return Promise.race([what, new Promise((_, no) => { t = setTimeout(() => no(new Error("no answer")), ms); })]).finally(() => clearTimeout(t)); };
  let bad = 0;
  try {
    for (const c of cases) {
      // One at a time, each with a time limit. A tab that goes down ends the run here.
      console.log(`${c.how}  ${c.line}`);
      const want = c.how === "ends" ? real(c.line, files) : null;
      let failed = 0;
      for (let i = 0; i < times; i++) {
        let r;
        try {
          if (!container) await within(90000, open());
          r = await within(30000, page.evaluate(async ({ line, how }) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const env = { HOME: "/home/me", DISPLAY: ":0", PATH: "/home/me/.harbour-os/bin:/usr/local/bin:/usr/bin:/bin", HARBOUR_LINE: line, NODE_OPTIONS: "--require /home/me/.harbour-os/lib/for-node.cjs" };
        const proc = await wc.spawn("node", [".harbour-os/lib/run-line.cjs"], { env, terminal: { cols: 200, rows: 24 } });
        let text = "", code = null;
        proc.output.pipeTo(new WritableStream({ write(s) { if (text.length < 200) text += s; } })).catch(() => {});
        proc.exit.then((c) => { code = c; });
        if (how !== "ends") await sleep(1500);
        if (how === "ctrlc") await proc.input.getWriter().write("\x03");
        if (how === "close") proc.kill();
        const from = Date.now();
        while (code === null && Date.now() - from < 7000) await sleep(50);
        const ms = Date.now() - from;
        if (code === null) proc.kill();
        await sleep(500);
        const ps = await wc.spawn("jsh", ["-c", " ps -ef"], { terminal: { cols: 200, rows: 50 } });
        let list = "";
        ps.output.pipeTo(new WritableStream({ write(s) { list += s; } }));
        await ps.exit;
        await sleep(100);
        const left = list.split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((w) => w.length > 7 && !/ps -ef/.test(w.join(" ")));
        return { code, ms, text, left: left.map((w) => w.slice(7).join(" ")) };
          }, c));
        } catch (error) { r = { down: error.message.split("\n")[0].slice(0, 100) }; }
        const printed = r.text?.replace(/\r/g, "");
        const why = r.down ? `the tab went down: ${r.down}` : r.code === null ? "did not end" : r.left.length ? `left running: ${r.left.join("; ")}`
          : c.how !== "ends" ? "" : !printed.trim() ? "printed nothing" : want !== null && printed.slice(0, 200) !== want ? `printed something else than ${JSON.stringify(want.slice(0, 60))}` : "";
        if (why) { failed++; console.log(`## ${why} ${JSON.stringify(r.text?.slice(0, 120) ?? "")}`); }
        if (times > 1 || r.down) await close();
      }
      if (times > 1) console.log(`   failed ${failed} of ${times}`);
      if (failed) bad++;
    }
    console.log(`endless: ${cases.length} lines, ${bad} wrong`);
    process.exitCode = bad ? 1 : 0;
  } finally {
    await close();
    fs.rmSync(out, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error.message.slice(0, 400)); process.exit(2); });
