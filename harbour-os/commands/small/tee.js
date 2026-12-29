// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, chunks, problem, reason } from "../lib/cli.js";
run("tee", async (argv) => {
  const { o, args } = parse(argv, { short: "aip", long: { append: "a", "ignore-interrupts": "i", "output-error::": "p" } });
  if (o.i) process.on("SIGINT", () => {});
  const files = [];
  for (const f of args) {
    if (f === "/dev/stderr") { files.push([f, 2]); continue; }
    if (f === "/dev/stdout") { files.push([f, 1]); continue; }
    try { files.push([f, fs.openSync(f, o.a ? "a" : "w")]); } catch (e) { problem(`${f}: ${reason(e)}`); }
  }
  for await (const c of chunks("-")) {
    for (const [f, fd] of files) {
      try { fs.writeFileSync(fd, c); } catch (e) { problem(`${f}: ${reason(e)}`); }
    }
    await out(c);
  }
});
