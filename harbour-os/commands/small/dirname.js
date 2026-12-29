// Page: harbour-os/commands.md.
import { run, out, parse, Fail } from "../lib/cli.js";
run("dirname", async (argv) => {
  const { o, args } = parse(argv, { short: "z", long: { zero: "z" } });
  if (!args.length) throw new Fail("missing operand");
  for (const a of args) {
    const t = a.replace(/(?<!^)\/+$/, "");
    const at = t.lastIndexOf("/");
    const d = at < 0 ? "." : t.slice(0, at).replace(/\/+$/, "") || "/";
    out(d + (o.z ? "\0" : "\n"));
  }
});
