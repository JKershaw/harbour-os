// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, Fail, problem, reason, quote } from "../lib/cli.js";
import { newMode, join, list, modeString } from "../lib/files.js";
run("chmod", async (argv) => {
  let deep = false, verbose = false, quiet = false, changes = false, reference;
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { rest.push(...argv.slice(i + 1)); break; }
    if (/^-[Rvfc]+$/.test(a)) { for (const c of a.slice(1)) { if (c === "R") deep = true; if (c === "v") verbose = true; if (c === "f") quiet = true; if (c === "c") changes = true; } }
    else if (a === "--recursive") deep = true;
    else if (a === "--verbose") verbose = true;
    else if (a.startsWith("--reference=")) reference = fs.statSync(a.slice(12)).mode & 0o7777;
    else if (a.startsWith("--")) throw new Fail(`unrecognized or unsupported option '${a}'`);
    else rest.push(a);
  }
  const spec = reference === undefined ? rest.shift() : null;
  if (!rest.length) throw new Fail("missing operand");
  if (spec !== null && newMode(spec, 0, false) === null) throw new Fail(`invalid mode: ${quote(spec)}`);
  function change(p, top) {
    try {
      const st = top ? fs.statSync(p) : fs.lstatSync(p);
      if (st.isSymbolicLink()) return;
      const before = st.mode & 0o7777;
      const after = reference ?? newMode(spec, st.mode, st.isDirectory(), process.umask());
      fs.chmodSync(p, after);
      if (verbose || (changes && before !== after)) out(`mode of ${quote(p)} ${before === after ? "retained as" : `changed from ${before.toString(8).padStart(4, "0")} to`} ${after.toString(8).padStart(4, "0")} (${modeString({ mode: after, isDirectory: () => false, isSymbolicLink: () => false, isFIFO: () => false, isSocket: () => false, isCharacterDevice: () => false, isBlockDevice: () => false }).slice(1)})\n`);
      if (deep && st.isDirectory()) for (const n of list(p)) change(join(p, n), false);
    } catch (e) { if (!quiet) problem(`cannot access ${quote(p)}: ${reason(e)}`); else process.exitCode = 1; }
  }
  for (const p of rest) change(p, true);
});
