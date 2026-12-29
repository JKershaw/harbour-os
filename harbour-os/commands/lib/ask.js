// Page: harbour-os/commands.md. A yes-or-no question, for rm -i, cp -i and mv -i.
import fs from "node:fs";
import { err } from "./cli.js";

export async function ask(question) {
  err(question);
  const yes = (line) => /^\s*y/i.test(line);
  // One letter at a time, so that the rest is left for others.
  const b = Buffer.alloc(1);
  let line = "";
  for (;;) {
    let n;
    try { n = fs.readSync(0, b, 0, 1, null); } catch (e) { if (e.code === "EAGAIN") { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); continue; } return false; }
    if (!n || b[0] === 10 || b[0] === 13) return yes(line);
    line += String.fromCharCode(b[0]);
  }
}
