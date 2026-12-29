// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, lineBatches, text, reason } from "../lib/cli.js";
run("rev", async (argv) => {
  const { args } = parse(argv);
  await eachFile(args, async (f) => {
    for await (const batch of lineBatches(f)) for (const line of batch) {
      const [s, enc] = text(line);
      await out([...s].reverse().join("") + (line.at(-1) === 10 ? "\n" : ""), enc);
    }
  }, (f, e) => `cannot open ${f}: ${reason(e)}`);
});
