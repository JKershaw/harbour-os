// Page: harbour-os/commands.md.
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import { run, out, parse, Fail, quote, reason } from "../lib/cli.js";
run("mktemp", async (argv) => {
  const { o, args } = parse(argv, { short: "dqutp:", long: { directory: "d", quiet: "q", "dry-run": "u", "tmpdir::": "tmpdir", "suffix:": "suffix" } });
  if (args.length > 1) throw new Fail("too many templates");
  let template = args[0] ?? "tmp.XXXXXXXXXX";
  let dir = typeof o.tmpdir === "string" ? o.tmpdir : o.p;
  if (args[0] === undefined || o.t || o.p !== undefined || o.tmpdir !== undefined) dir ||= process.env.TMPDIR || os.tmpdir();
  if (o.suffix !== undefined) {
    if (!template.endsWith("X")) throw new Fail(`with --suffix, template ${quote(template)} must end in X`);
    template += o.suffix;
  }
  const m = /^(.*?)(X{3,})([^X/]*)$/.exec(template);
  if (!m) throw new Fail(`too few X's in template ${quote(template)}`);
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let tries = 0; ; tries++) {
    const made = m[1] + [...crypto.randomBytes(m[2].length)].map((b) => letters[b % 62]).join("") + m[3];
    const full = dir ? dir.replace(/\/$/, "") + "/" + made : made;
    try {
      if (!o.u) o.d ? fs.mkdirSync(full, { mode: 0o700 }) : fs.closeSync(fs.openSync(full, "wx", 0o600));
      out(full + "\n");
      return 0;
    } catch (e) {
      if (e.code === "EEXIST" && tries < 100) continue;
      if (o.q) return 1;
      throw new Fail(`failed to create ${o.d ? "directory" : "file"} via template ${quote(template)}: ${reason(e)}`);
    }
  }
});
