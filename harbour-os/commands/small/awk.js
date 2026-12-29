// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, Fail, reason } from "../lib/cli.js";
import { parseProgram } from "../lib/awk/parse.js";
import { runAwk } from "../lib/awk/run.js";
import { unquote } from "../lib/awk/lex.js";
run("awk", async (argv) => {
  const sources = [], assigns = [];
  let separator, i = 0;
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { i++; break; }
    if (a === "-" || a[0] !== "-") break;
    const value = (rest) => { if (rest) return rest; if (i + 1 >= argv.length) throw new Fail(`option requires an argument -- '${a[1]}'`, 2); return argv[++i]; };
    if (a[1] === "F") separator = value(a.slice(2));
    else if (a.startsWith("--field-separator=")) separator = a.slice(18);
    else if (a[1] === "v") assigns.push(value(a.slice(2)));
    else if (a[1] === "f") { const f = value(a.slice(2)); try { sources.push(fs.readFileSync(f === "-" ? 0 : f, "utf8")); } catch (e) { throw new Fail(`can't open source file '${f}' (${reason(e)})`, 2); } }
    else if (a[1] === "e") sources.push(value(a.slice(2)));
    else if (a === "--posix" || a === "--re-interval") continue;
    else throw new Fail(`unrecognized or unsupported option '${a}'`, 2);
  }
  if (!sources.length) {
    if (i >= argv.length) throw new Fail("usage: awk [-F fs] [-v var=value] [-f progfile | 'prog'] [file ...]", 2);
    sources.push(argv[i++]);
  }
  if (separator !== undefined) separator = separator === "t" ? "\t" : unquote(separator);
  return runAwk(parseProgram(sources.join("\n")), { assigns, args: argv.slice(i), fs: separator });
}, { failure: 2 });
