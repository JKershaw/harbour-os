// Page: harbour-os/commands.md.
import { run, out } from "../lib/cli.js";
import { unescape } from "../lib/format.js";
run("echo", async (argv) => {
  let newline = true, escapes = false, i = 0;
  for (; i < argv.length && /^-[neE]+$/.test(argv[i]); i++) {
    for (const c of argv[i].slice(1)) { if (c === "n") newline = false; else escapes = c === "e"; }
  }
  const line = argv.slice(i).join(" ");
  if (!escapes) out(line + (newline ? "\n" : ""));
  else {
    const [b, stopped] = unescape(line, "echo");
    out(b); if (newline && !stopped) out("\n");
  }
  return 0;
});
