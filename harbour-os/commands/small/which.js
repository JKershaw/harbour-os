// Page: harbour-os/commands.md.
import { run, out, parse } from "../lib/cli.js";
import { which } from "../lib/spawn.js";
run("which", async (argv) => {
  const { o, args } = parse(argv, { short: "as", long: { all: "a" }, code: 2 });
  let code = args.length ? 0 : 1;
  for (const cmd of args) {
    const dirs = cmd.includes("/") ? [""] : (process.env.PATH ?? "").split(":");
    const found = [];
    for (const d of dirs) {
      const p = which(cmd.includes("/") ? cmd : `${d || "."}/${cmd}`);
      if (p) { found.push(p); if (!o.a) break; }
    }
    if (!found.length) code = 1;
    else if (!o.s) out(found.join("\n") + "\n");
  }
  return code;
});
