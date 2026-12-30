// The commands as they are used: all of them built together, so that inside `bash` a separate command takes the
// place of one of the library's where the library answers wrongly. `bash`'s own tests build `bash` alone.
import './own-path.cjs';
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { build } from "../build.js";
import { cases, compare, several } from "../bash/test/compare.js";

const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-whole-"));
await build(OUT);
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

test("inside bash, the same as the real ones", async (t) => {
  const list = cases("whole");
  const got = await several(list, (c) => compare(c, OUT), Math.max(4, os.availableParallelism()));
  for (const [i, c] of list.entries()) await t.test(c.name, () => assert.ok(got[i].same, got[i].why));
});

test("type says which app a command belongs to", () => {
  // What Apps writes into `.harbour-os/apps`, which comes last in PATH.
  const apps = path.join(OUT, "apps"), file = path.join(apps, "serve");
  fs.mkdirSync(apps);
  fs.writeFileSync(file, "#!/usr/bin/env node\n// app http-server\nconsole.log('served')\n", { mode: 0o755 });
  const env = { ...process.env, PATH: `${OUT}/bin:${process.env.PATH}:${apps}` };
  const said = (line) => spawnSync(path.join(OUT, "bin/bash"), ["-c", line], { env, encoding: "utf8" }).stdout;
  assert.equal(said("type serve; type -a serve"), `serve is ${file}, from the app http-server\n`.repeat(2));
  assert.equal(said("type -t serve; type -p serve; command -v serve; which serve; serve"), `file\n${file}\n${file}\n${file}\nserved\n`);
  assert.doesNotMatch(said("type grep cd"), /from the app/);
});
