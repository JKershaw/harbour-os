// Page: harbour-os/commands.md. Starting other programs, for env, timeout, time, watch, xargs, find and awk.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { flush, note, reason } from "./cli.js";

/**
 * Whether a file may be run. `access` doesn't say the same everywhere, so the file's own marks are read too.
 * Throws if there is nothing there.
 */
export function mayRun(p) {
  fs.accessSync(p, fs.constants.X_OK);
  const s = fs.statSync(p);
  return s.isDirectory() || (s.mode & 0o111) !== 0;
}
/** Where a command is on PATH, or null. */
export function which(cmd, env = process.env) {
  const tries = cmd.includes("/") ? [cmd] : (env.PATH ?? "").split(":").map((d) => `${d || "."}/${cmd}`);
  for (const p of tries) {
    try {
      if (mayRun(p) && fs.statSync(p).isFile()) return p;
    } catch { /* not this one */ }
  }
  return null;
}
/** Sends a signal to a child. */
export function stop(child, signal) {
  // The whole family, where the system can say who belongs to it.
  try { process.kill(-child.pid, signal); } catch { child.kill(signal); }
}
/** Runs a program and gives its exit code as a shell would: 127 not found, 126 can't run. */
export function start(command, args, options = {}) {
  flush();
  return new Promise((done) => {
    const { onChild, ...rest } = options;
    const fail = (e) => { note(`${command}: ${reason(e)}`); done(e.code === "ENOENT" ? 127 : 126); };
    let child;
    try { child = spawn(command, args, { stdio: "inherit", ...rest }); } catch (e) { return fail(e); }
    onChild?.(child);
    child.on("error", fail);
    child.on("close", (code, signal) => done(code ?? 128 + (os.constants.signals[signal] ?? 0)));
  });
}
