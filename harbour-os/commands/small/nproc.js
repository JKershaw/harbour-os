// Page: harbour-os/commands.md.
import os from "node:os";
import { run, out, parse, integer, Fail, quote } from "../lib/cli.js";
run("nproc", (argv) => {
  const { o, args } = parse(argv, { long: { all: "all", "ignore:": "ignore" } });
  if (args.length) throw new Fail(`extra operand ${quote(args[0])}`);
  let n = os.availableParallelism?.() ?? os.cpus().length;
  if (o.all) n = os.cpus().length || n;
  else {
    const set = parseInt(process.env.OMP_NUM_THREADS ?? "", 10), most = parseInt(process.env.OMP_THREAD_LIMIT ?? "", 10);
    if (set > 0) n = set;
    if (most > 0) n = Math.min(n, most);
  }
  if (!n) throw new Fail("this computer doesn't say how many processors it has");
  out(`${Math.max(1, n - (o.ignore === undefined ? 0 : integer(o.ignore, "number")))}\n`);
  return 0;
});
