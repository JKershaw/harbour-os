// Page: harbour-os/commands.md.
import { run, out, parse, Fail, quote } from "../lib/cli.js";
run("basename", async (argv) => {
  const { o, args } = parse(argv, { short: "azs:", long: { multiple: "a", zero: "z", "suffix:": "s" }, stopAtOperand: true });
  if (!args.length) throw new Fail("missing operand");
  const many = o.a || o.s !== undefined;
  if (!many && args.length > 2) throw new Fail(`extra operand ${quote(args[2])}`);
  const suffix = o.s ?? (many ? "" : args[1] ?? "");
  for (const a of many ? args : [args[0]]) {
    let b = a.replace(/\/+$/, "");
    b = b === "" ? (a ? "/" : "") : b.slice(b.lastIndexOf("/") + 1);
    if (suffix && b.endsWith(suffix) && b !== suffix) b = b.slice(0, -suffix.length);
    out(b + (o.z ? "\0" : "\n"));
  }
});
