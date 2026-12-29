// Page: harbour-os/commands.md. Which programs hold a port or a file. Linux says in /proc; the runtime doesn't.
import fs from "node:fs";
import net from "node:net";
import { run, out, parse, note, Fail, reason } from "../lib/cli.js";
import { userName } from "../lib/files.js";

function sockets() {
  const found = new Map();
  for (const [file, type, protocol] of [["tcp", "IPv4", "TCP"], ["tcp6", "IPv6", "TCP"], ["udp", "IPv4", "UDP"], ["udp6", "IPv6", "UDP"]]) {
    let text;
    try { text = fs.readFileSync(`/proc/net/${file}`, "utf8"); } catch { continue; }
    for (const line of text.split("\n").slice(1)) {
      const w = line.trim().split(/\s+/);
      if (w.length < 10) continue;
      const address = (a) => {
        const [host, port] = a.split(":");
        const bytes = host.match(/.{8}/g).flatMap((g) => g.match(/../g).reverse()).map((x) => parseInt(x, 16));
        const name = bytes.every((b) => !b) ? "*" : bytes.length === 4 ? (bytes[0] === 127 ? "localhost" : bytes.join(".")) : bytes.slice(0, 15).every((b) => !b) && bytes[15] === 1 ? "[::1]" : `[${Buffer.from(bytes).toString("hex").match(/.{4}/g).join(":")}]`;
        return { name, port: parseInt(port, 16) };
      };
      const state = protocol === "UDP" ? "" : ({ "01": "ESTABLISHED", "0A": "LISTEN", "06": "TIME_WAIT", "08": "CLOSE_WAIT" }[w[3]] ?? "OTHER");
      found.set(w[9], { type, protocol, state, local: address(w[1]), remote: address(w[2]) });
    }
  }
  return found;
}
function processes() {
  const list = [];
  for (const pid of fs.readdirSync("/proc").filter((n) => /^\d+$/.test(n)).sort((a, b) => a - b)) {
    try {
      const command = fs.readFileSync(`/proc/${pid}/comm`, "utf8").trim();
      const uid = fs.statSync(`/proc/${pid}`).uid;
      const files = [];
      for (const fd of fs.readdirSync(`/proc/${pid}/fd`)) {
        try { files.push([fd, fs.readlinkSync(`/proc/${pid}/fd/${fd}`)]); } catch { /* closed meanwhile */ }
      }
      try { files.push(["cwd", fs.readlinkSync(`/proc/${pid}/cwd`)]); } catch { /* not ours to see */ }
      list.push({ pid: Number(pid), command, uid, files });
    } catch { /* gone, or somebody else's */ }
  }
  return list;
}
const busy = (port) => new Promise((done) => {
  const server = net.createServer();
  server.once("error", (e) => done(e.code === "EADDRINUSE"));
  server.listen(port, () => server.close(() => done(false)));
});
run("lsof", async (argv) => {
  // "-i :3000" is as good as "-i:3000".
  argv = argv.reduce((all, a) => (/i$/.test(all.at(-1) ?? "") && /^-\w*i$/.test(all.at(-1)) && /^([46]?(tcp|udp)\b|[46]?[:@])/i.test(a) ? (all[all.length - 1] += a) : all.push(a), all), []);
  const { o, opts, args } = parse(argv, { short: "i::tPnp:as:c:lw", long: {} });
  const internet = opts.filter(([k]) => k === "i").map(([, v]) => {
    if (v === true) return {};
    const m = /^([46])?(tcp|udp)?(?:@([\w.\-]+|\[[^\]]*\]))?(?::(\d+)(?:-(\d+))?)?$/i.exec(v);
    if (!m) throw new Fail(`unacceptable port specification in: -i ${v}`);
    return { version: m[1], protocol: m[2]?.toUpperCase(), host: m[3], from: m[4] && +m[4], to: m[4] && +(m[5] ?? m[4]) };
  });
  let states = null;
  for (const [k, v] of opts) {
    if (k !== "s") continue;
    const m = /^(TCP|UDP):(.+)$/i.exec(v);
    if (!m) throw new Fail(`option -s${v === true ? "" : " " + v} is not supported`);
    states = m[2].toUpperCase().split(",");
  }
  const pids = o.p === undefined ? null : String(o.p).split(",").map(Number);

  if (!fs.existsSync("/proc/net/tcp")) {
    // No list of anything here. The one thing that can be found out is whether a port is taken.
    if (!internet.length || internet.some((q) => q.from === undefined) || pids || args.length) throw new Fail("this computer keeps no list of open files or ports. It can only be asked whether one port is taken: lsof -i :PORT");
    for (const q of internet) {
      for (let port = q.from; port <= Math.min(q.to, q.from + 99); port++) {
        if (await busy(port)) note(`something is listening on port ${port}, but this computer can't say which program. Stop it where it was started, or look in ps -ef`);
      }
    }
    return 1;
  }

  const net_ = sockets();
  const rows = [];
  const wanted = args.map((a) => { try { return fs.realpathSync(a); } catch (e) { note(`status error on ${a}: ${reason(e)}`); return null; } }).filter(Boolean);
  if (args.length && !wanted.length) return 1;
  for (const p of processes()) {
    const byPid = pids ? pids.includes(p.pid) : null;
    const byCommand = o.c === undefined ? null : p.command.startsWith(o.c);
    for (const [fd, target] of p.files) {
      const inode = /^socket:\[(\d+)\]$/.exec(target)?.[1];
      const s = inode && net_.get(inode);
      const tests = [];
      if (byPid !== null) tests.push(byPid);
      if (byCommand !== null) tests.push(byCommand);
      if (internet.length) tests.push(!!s && internet.some((q) => (!q.protocol || s.protocol === q.protocol) && (!q.version || s.type === "IPv" + q.version) && (q.from === undefined || [s.local.port, s.state === "LISTEN" ? -1 : s.remote.port].some((x) => x >= q.from && x <= q.to))));
      if (args.length) tests.push(wanted.includes(target));
      // Several choices add up; -a asks for all of them.
      if (tests.length && !(o.a ? tests.every(Boolean) : tests.some(Boolean))) continue;
      if (states && !(s && states.includes(s.state))) continue;
      rows.push({ p, fd, target, s });
    }
  }
  if (!rows.length) return 1;
  if (o.t) { for (const pid of new Set(rows.map((r) => r.p.pid))) out(pid + "\n"); return 0; }
  const table = [["COMMAND", "PID", "USER", "FD", "TYPE", "NODE", "NAME"]];
  for (const { p, fd, target, s } of rows) {
    let type = "unknown", node = "", name = target;
    if (s) {
      type = s.type; node = s.protocol;
      name = `${s.local.name}:${s.local.port || "*"}` + (s.remote.port ? `->${s.remote.name}:${s.remote.port}` : "") + (s.state ? ` (${s.state})` : "");
    } else {
      try { const st = fs.statSync(`/proc/${p.pid}/${fd === "cwd" ? "cwd" : "fd/" + fd}`); type = st.isDirectory() ? "DIR" : st.isFIFO() ? "FIFO" : st.isCharacterDevice() ? "CHR" : st.isSocket() ? "unix" : "REG"; node = String(st.ino); } catch { /* gone */ }
    }
    table.push([p.command.slice(0, 9), String(p.pid), userName(p.uid), /^\d+$/.test(fd) ? fd + "u" : fd, type, node, name]);
  }
  const widths = table[0].map((_, i) => Math.max(...table.map((r) => r[i].length)));
  for (const r of table) out(r.map((c, i) => (i === 6 ? c : i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join(" ") + "\n");
});
