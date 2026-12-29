// Page: harbour-os/commands.md. Only random ones, which is what the original makes where it has good random numbers.
import { randomUUID } from "node:crypto";
import { run, out, parse, Fail } from "../lib/cli.js";
run("uuidgen", (argv) => {
  const { args } = parse(argv, { short: "r", long: { random: "r" } });
  if (args.length) throw new Fail("usage: uuidgen [-r]");
  out(randomUUID() + "\n");
  return 0;
});
