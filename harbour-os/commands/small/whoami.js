// Page: harbour-os/commands.md.
import { run, out, parse, Fail, quote } from "../lib/cli.js";
import { userName } from "../lib/files.js";
run("whoami", async (argv) => {
  const { args } = parse(argv);
  if (args.length) throw new Fail(`extra operand ${quote(args[0])}`);
  // The same name that ls shows.
  const who = userName(process.geteuid?.() ?? process.getuid());
  out(who + "\n");
});
