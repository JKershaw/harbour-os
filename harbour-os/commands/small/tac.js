// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, readAll, reason, quote } from "../lib/cli.js";
run("tac", async (argv) => {
  const { args } = parse(argv);
  await eachFile(args, async (f) => {
    const b = await readAll(f);
    let end = b.length;
    while (end > 0) {
      const at = end >= 2 ? Uint8Array.prototype.lastIndexOf.call(b, 10, end - 2) : -1;
      await out(b.subarray(at + 1, end));
      end = at + 1;
    }
  }, (f, e) => `failed to open ${quote(f)} for reading: ${reason(e)}`);
});
