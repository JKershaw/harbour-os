// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, problem, Fail, quote, status } from "../lib/cli.js";
import { userName, groupName } from "../lib/files.js";
const rows = (file) => { try { return fs.readFileSync(file, "utf8").split("\n").filter((l) => l && l[0] !== "#").map((l) => l.split(":")); } catch { return []; } };
run("id", (argv) => {
  const { o, args } = parse(argv, { short: "ugGnrzaZ", long: { user: "u", group: "g", groups: "G", name: "n", real: "r", zero: "z", context: "Z" } });
  if (o.Z) throw new Fail("--context (-Z) works only on an SELinux-enabled kernel");
  if ([o.u, o.g, o.G].filter(Boolean).length > 1) throw new Fail('cannot print "only" of more than one choice');
  const one = o.u || o.g || o.G;
  if (!one && (o.n || o.r || o.z)) throw new Fail(o.z ? "option --zero not permitted in default format" : "cannot print only names or real IDs in default format");
  const passwd = rows("/etc/passwd"), group = rows("/etc/group");
  for (const who of args.length ? args : [null]) {
    let uid, gid, groups, euid, egid, name;
    if (who === null) {
      if (!process.getuid) throw new Fail("this computer doesn't say who you are");
      uid = process.getuid(); gid = process.getgid(); euid = process.geteuid?.() ?? uid; egid = process.getegid?.() ?? gid;
      groups = [...new Set([egid, ...process.getgroups()])];
      name = userName(euid);
    } else {
      const u = passwd.find((r) => r[0] === who) ?? passwd.find((r) => r[2] === who);
      if (!u) { problem(`${quote(who)}: no such user`); continue; }
      [name, uid, gid] = [u[0], Number(u[2]), Number(u[3])];
      euid = uid; egid = gid;
      groups = [...new Set([gid, ...group.filter((r) => (r[3] ?? "").split(",").includes(name)).map((r) => Number(r[2]))])];
    }
    const user = o.r ? uid : euid, grp = o.r ? gid : egid;
    const end = o.z ? "\0" : "\n";
    if (o.u) out((o.n ? userName(user) : user) + end);
    else if (o.g) out((o.n ? groupName(grp) : grp) + end);
    else if (o.G) out(groups.map((g) => (o.n ? groupName(g) : g)).join(o.z ? "\0" : " ") + (o.z && args.length > 1 ? "\0\0" : end));
    else {
      const n = (id, of) => `${id}(${of(id)})`;
      out(`uid=${n(uid, userName)} gid=${n(gid, groupName)}${euid !== uid ? ` euid=${n(euid, userName)}` : ""}${egid !== gid ? ` egid=${n(egid, groupName)}` : ""} groups=${groups.map((g) => n(g, groupName)).join(",")}\n`);
    }
  }
  return status;
});
