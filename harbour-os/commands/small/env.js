// Page: harbour-os/commands.md. Also printenv's job when given nothing.
import { run, out, Fail } from "../lib/cli.js";
import fs from "node:fs";
import { start, which } from "../lib/spawn.js";
run("env", async (argv) => {
  let env = { ...process.env }, zero = false, folder, i = 0;
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { i++; break; }
    if (a === "-" || a === "-i" || a === "--ignore-environment") env = {};
    else if (a === "-0" || a === "--null") zero = true;
    else if (a.startsWith("--unset=")) delete env[a.slice(8)];
    else if (a.startsWith("-u")) delete env[a.slice(2) || argv[++i]];
    else if (a.startsWith("--chdir=")) folder = a.slice(8);
    else if (a.startsWith("-C")) folder = a.slice(2) || argv[++i];
    else if (a.startsWith("-S")) argv.splice(i + 1, 0, ...(a.slice(2) || argv.splice(i + 1, 1)[0]).split(/\s+/).filter(Boolean));
    else if (a.startsWith("-")) throw new Fail(`invalid or unsupported option '${a}'`, 125);
    else break;
  }
  for (; i < argv.length && argv[i].indexOf("=") > 0; i++) env[argv[i].slice(0, argv[i].indexOf("="))] = argv[i].slice(argv[i].indexOf("=") + 1);
  if (i >= argv.length) {
    for (const [k, v] of Object.entries(env)) out(`${k}=${v}${zero ? "\0" : "\n"}`);
    return 0;
  }
  // With no PATH left, the original still finds the usual programs. Here the usual places are on the PATH it was given.
  const found = env.PATH === undefined && !argv[i].includes("/") ? which(argv[i]) : null;
  // One of ours is a script for `node`, which couldn't be found either, so it is handed to the `node` that runs this.
  if (found && fs.readFileSync(found).subarray(0, 19).toString() === "#!/usr/bin/env node") return start(process.execPath, [found, ...argv.slice(i + 1)], { env, cwd: folder });
  return start(found ?? argv[i], argv.slice(i + 1), { env, cwd: folder, argv0: argv[i] });
}, { failure: 125 });
