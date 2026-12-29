// Page: harbour-os/commands.md.
import { run, outForEver } from "../lib/cli.js";
run("yes", async (argv) => {
  if (argv[0] === "--") argv = argv.slice(1);
  const line = (argv.length ? argv.join(" ") : "y") + "\n";
  const block = Buffer.from(line.repeat(Math.max(1, Math.floor(32768 / line.length))));
  for (;;) await outForEver(block);
});
