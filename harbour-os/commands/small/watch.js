// Page: harbour-os/commands.md.
import { spawnSync } from "node:child_process";
import { run, out, flush, Fail, quote, note } from "../lib/cli.js";
import { strftime } from "../lib/date.js";
run("watch", async (argv) => {
  let every = 2, title = true, exact = false, untilChange = false, onError = false, i = 0;
  for (; i < argv.length && argv[i].startsWith("-"); i++) {
    const a = argv[i];
    if (a === "--") { i++; break; }
    if (a.startsWith("-n") || a.startsWith("--interval")) every = Number(a.replace(/^(-n|--interval=?)/, "") || argv[++i]);
    else if (a === "-t" || a === "--no-title") title = false;
    else if (a === "-x" || a === "--exec") exact = true;
    else if (a === "-g" || a === "--chgexit") untilChange = true;
    else if (a === "-e" || a === "--errexit") onError = true;
    // Only the looks: said, and left out.
    else if (a === "-d" || a === "--differences" || a === "-c" || a === "--color") note(`${a} is ignored`);
    else throw new Fail(`invalid or unsupported option '${a}'`);
  }
  if (i >= argv.length) throw new Fail("usage: watch [-tgex] [-n SECONDS] COMMAND");
  if (!Number.isFinite(every)) throw new Fail("failed to parse argument");
  every = Math.max(0.1, every);
  const words = argv.slice(i), line = words.join(" ");
  let before;
  for (;;) {
    const r = exact ? spawnSync(words[0], words.slice(1), { maxBuffer: 1 << 26 }) : spawnSync("sh", ["-c", line], { maxBuffer: 1 << 26 });
    if (r.error) throw new Fail(`cannot run ${quote(line)}: ${r.error.message}`);
    const text = Buffer.concat([r.stdout ?? Buffer.alloc(0), r.stderr ?? Buffer.alloc(0)]);
    if (process.stdout.isTTY) out("\x1b[H\x1b[2J");
    if (title) out(`Every ${every.toFixed(1)}s: ${line}    ${strftime("%a %b %e %H:%M:%S %Y", new Date())}\n\n`);
    out(text);
    flush();
    if (onError && r.status) return 8;
    if (untilChange && before && !before.equals(text)) return 0;
    before = text;
    await new Promise((ok) => setTimeout(ok, every * 1000));
  }
});
