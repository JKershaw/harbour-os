// Page: harbour-os/commands.md. What the commands that look at files share.
import fs from "node:fs";
import path from "node:path";

export const join = (dir, n) => (dir.endsWith("/") ? dir + n : dir + "/" + n);
export const lstat = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
export const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };
export const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const list = (dir) => fs.readdirSync(dir).sort(byName);
export const base = (p) => path.posix.basename(p) || "/";

let users;
function table(file) {
  const t = new Map();
  try {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const [n, , id] = line.split(":");
      if (id !== undefined && !t.has(Number(id))) t.set(Number(id), n);
    }
  } catch { /* there may be no such file in a browser */ }
  return t;
}
export function userName(uid) {
  users ??= { u: table("/etc/passwd"), g: table("/etc/group") };
  return users.u.get(uid) ?? (uid === (process.getuid?.() ?? 0) ? process.env.USER || process.env.HOME?.split("/").pop() || "me" : String(uid));
}
export function groupName(gid) {
  users ??= { u: table("/etc/passwd"), g: table("/etc/group") };
  return users.g.get(gid) ?? (gid === (process.getgid?.() ?? 0) ? process.env.USER || process.env.HOME?.split("/").pop() || "me" : String(gid));
}

export function typeName(st) {
  if (st.isDirectory()) return "directory";
  if (st.isSymbolicLink()) return "symbolic link";
  if (st.isFIFO()) return "fifo";
  if (st.isSocket()) return "socket";
  if (st.isCharacterDevice()) return "character special file";
  if (st.isBlockDevice()) return "block special file";
  return st.size === 0 ? "regular empty file" : "regular file";
}
export function modeString(st) {
  const m = st.mode;
  const t = st.isDirectory() ? "d" : st.isSymbolicLink() ? "l" : st.isFIFO() ? "p" : st.isSocket() ? "s" : st.isCharacterDevice() ? "c" : st.isBlockDevice() ? "b" : "-";
  const trio = (shift, special, ch) => {
    const x = (m >> shift) & 1;
    return ((m >> shift) & 4 ? "r" : "-") + ((m >> shift) & 2 ? "w" : "-") + (m & special ? (x ? ch : ch.toUpperCase()) : x ? "x" : "-");
  };
  return t + trio(6, 0o4000, "s") + trio(3, 0o2000, "s") + trio(0, 0o1000, "t");
}
/** 1.0K, 23M: rounds up, as GNU does with -h. */
export function human(n, si = false) {
  const k = si ? 1000 : 1024;
  if (n < k) return String(n);
  let u = -1;
  do { n /= k; u++; } while (n >= k && u < 5);
  let s = n < 10 ? (Math.ceil(n * 10) / 10) : Math.ceil(n);
  if (s >= k && u < 5) { s = 1; u++; }
  return (s < 10 ? s.toFixed(1) : String(s)) + (si ? "kMGTPE" : "KMGTPE")[u];
}
/** 512-byte blocks, worked out from the size where the system doesn't say. */
export const blocks = (st) => (st.blocks === undefined ? Math.ceil(st.size / 4096) * 8 : st.blocks);

/** chmod's "u+x,go-w" or "755", applied to a mode. Returns null when it makes no sense. */
export function newMode(spec, mode, isDir, umask = 0o022) {
  if (/^[0-7]{1,4}$/.test(spec)) return parseInt(spec, 8) | (isDir && spec.length < 4 ? mode & 0o6000 : 0);
  let m = mode & 0o7777;
  for (const clause of spec.split(",")) {
    const c = /^([ugoa]*)((?:[-+=][rwxXst]*)+)$/.exec(clause);
    if (!c) return null;
    const who = c[1].includes("a") ? "ugo" : c[1] || "ugo";
    for (const [, op, perms] of c[2].matchAll(/([-+=])([rwxXst]*)/g)) {
      let bits = 0, clear = 0;
      for (const w of who) {
        const shift = { u: 6, g: 3, o: 0 }[w];
        clear |= 7 << shift;
        for (const p of perms) {
          if (p === "r") bits |= 4 << shift;
          if (p === "w") bits |= 2 << shift;
          if (p === "x" || (p === "X" && (isDir || m & 0o111))) bits |= 1 << shift;
          if (p === "s") bits |= w === "u" ? 0o4000 : w === "g" ? 0o2000 : 0;
          if (p === "t" && w === "o") bits |= 0o1000;
        }
      }
      if (!c[1]) bits &= ~umask;
      if (op === "+") m |= bits;
      else if (op === "-") m &= ~bits;
      else m = (m & ~clear) | bits;
    }
  }
  return m;
}
