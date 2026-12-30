// Lines with no end (test/endless/lines.js): ours, here. Each has a time limit, and they run one at a time.
import './own-path.cjs';
import { test, before, after } from "node:test";
import assert from "node:assert";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "../build.js";
import lines, { files, more, never } from "./endless/lines.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-endless-"));
const bin = path.join(dir, "out", "bin");
before(async () => {
  await build(path.join(dir, "out"));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text, { mode: 0o755 });
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** In a process group of its own, so that nothing of it is left behind, whatever happens. */
function run(line, { ms = 8000, stop, env = {} } = {}) {
  return new Promise((done) => {
    const child = spawn(path.join(bin, "bash"), ["-c", line], { cwd: dir, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...env } });
    let out = "", late = false;
    child.stdout.on("data", (d) => { if (out.length < 200) out += d; });
    child.stderr.resume();
    const signal = (s) => { try { process.kill(-child.pid, s); } catch { /* all of it has ended */ } };
    const interrupt = stop && setTimeout(() => signal(stop), 1000);
    const limit = setTimeout(() => { late = true; signal("SIGKILL"); }, ms);
    child.on("close", () => { clearTimeout(limit); clearTimeout(interrupt); signal("SIGKILL"); done({ out: out.split("\n")[0], late }); });
  });
}
// A `node` loop that never pauses never hears that its reader has gone, so with the real commands it has no end here
// either. Nothing here stops it.
const ending = [...lines, ...more].filter((line) => !/(sync|big)\.js/.test(line));

for (const env of [{}, { HARBOUR_NO_FDS: "1" }]) {
  const how = env.HARBOUR_NO_FDS ? ", copying as in the runtime" : "";
  test(`lines whose reader has had enough end${how}`, async () => {
    const bad = [];
    for (const line of ending) {
      const r = await run(line, { env });
      if (r.late || !r.out) bad.push(`${line} => ${JSON.stringify(r)}`);
    }
    assert.deepStrictEqual(bad, []);
  });
  test(`Ctrl+C and closing end the lines that have no end${how}`, async () => {
    const bad = [];
    for (const stop of ["SIGINT", "SIGTERM"]) for (const line of never) if ((await run(line, { stop, env, ms: 7000 })).late) bad.push(`${stop} ${line}`);
    assert.deepStrictEqual(bad, []);
  });
}
