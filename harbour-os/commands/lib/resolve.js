// Page: harbour-os/commands.md. Following links to a full path, for readlink and realpath.
import fs from "node:fs";
import path from "node:path";

/** `need`: "all" parts exist, all but the last ("parents"), or "none". */
export function resolve(p, need) {
  const missing = (code) => Object.assign(new Error(code), { code });
  if (p === "") throw missing("ENOENT");
  const parts = (p.startsWith("/") ? p : process.cwd() + "/" + p).split("/");
  let done = "/", hops = 0;
  while (parts.length) {
    const part = parts.shift();
    if (part === "" || part === ".") continue;
    if (part === "..") { done = path.posix.dirname(done); continue; }
    const next = path.posix.join(done, part);
    const last = parts.every((x) => x === "");
    let st;
    try { st = fs.lstatSync(next); } catch (e) {
      if (need === "none" || (need === "parents" && last && e.code === "ENOENT")) { done = next; continue; }
      throw e;
    }
    if (st.isSymbolicLink()) {
      if (++hops > 40) throw missing("ELOOP");
      const to = fs.readlinkSync(next);
      if (to.startsWith("/")) done = "/";
      parts.unshift(...to.split("/"));
      continue;
    }
    if (need !== "none" && !st.isDirectory() && (parts.length > 0)) throw missing("ENOTDIR");
    done = next;
  }
  return done;
}
