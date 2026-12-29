// Page: harbour-os/commands.md, "curl": `wget` fetches a file in the same way, with the options named there.
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { inTab } from "../lib/here.js";
import path from "node:path";
import { run, out, err, parse, reason, Fail } from "../lib/cli.js";

/** Its exit codes: 1 other, 2 what was typed, 3 the file, 4 the network, 5 the certificate, 8 the server said no. */
const failed = (code, message) => new Fail(message, code);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

run("wget", async (argv) => {
  const { o, opts, args } = parse(argv, {
    short: "O:qP:cT:t:", code: 2,
    long: { "output-document:": "O", quiet: "q", "directory-prefix:": "P", continue: "c", "timeout:": "T", "tries:": "t", "header:": "header", "post-data:": "post" },
  });
  if (!args.length) throw failed(1, "missing URL");
  const headers = {};
  for (const [k, v] of opts) if (k === "header") {
    const at = v.indexOf(":");
    if (at < 1) throw failed(2, `unable to parse header '${v}'`);
    headers[v.slice(0, at).trim().toLowerCase()] = [v.slice(0, at).trim(), v.slice(at + 1).trim()];
  }
  const seconds = o.T === undefined ? 900 : Number(o.T);
  const tries = o.t === undefined ? 20 : o.t === "inf" ? Infinity : Number(o.t) || Infinity;
  if (!(seconds >= 0) || Number.isNaN(tries)) throw failed(2, "invalid number");
  const say = (t) => { if (!o.q) err(t + "\n"); };
  const whole = o.O === undefined ? null : o.O === "-" ? "-" : o.O;
  let fd = null, code = 0;
  if (whole && whole !== "-" && !o.c) try { fd = fs.openSync(whole, "w"); } catch (e) { throw failed(1, `${whole}: ${reason(e)}`); }

  /** One request, redirects followed. */
  const request = async (address, from) => {
    let url = address, body = o.post === undefined ? null : Buffer.from(o.post);
    for (let n = 0; n <= 20; n++) {
      if (url.protocol !== "http:" && url.protocol !== "https:") throw failed(1, `${url.href}: Unsupported scheme '${url.protocol.slice(0, -1)}'.`);
      const send = { "user-agent": ["User-Agent", "Wget/1.21 (Harbour OS)"], accept: ["Accept", "*/*"], "accept-encoding": ["Accept-Encoding", "identity"] };
      if (body) { send["content-type"] = ["Content-Type", "application/x-www-form-urlencoded"]; send["content-length"] = ["Content-Length", String(body.length)]; }
      if (url.username) send.authorization = ["Authorization", "Basic " + Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString("base64")];
      if (from) send.range = ["Range", `bytes=${from}-`];
      Object.assign(send, headers);
      const res = await new Promise((done, fail) => {
        const late = () => req.destroy(Object.assign(new Error("Read error (Connection timed out)"), { code: "ETIMEDOUT" }));
        const req = (url.protocol === "https:" ? https : http).request(
          { protocol: url.protocol, hostname: url.hostname.replace(/^\[|\]$/g, ""), port: url.port || undefined, path: url.pathname + url.search, method: body ? "POST" : "GET", headers: Object.fromEntries(Object.values(send)) },
          (res) => { clearTimeout(timer); if (seconds) req.setTimeout(seconds * 1000, late); done(res); });
        // A timer of our own until the answer begins: a socket's counts only once it is connected.
        const timer = seconds ? setTimeout(late, seconds * 1000) : undefined;
        req.on("error", (e) => { clearTimeout(timer); fail(e); });
        req.end(body ?? undefined);
      });
      const to = res.headers.location;
      if (to && [301, 302, 303, 307, 308].includes(res.statusCode)) {
        res.resume();
        if (res.statusCode < 307) body = null;
        url = new URL(to, url);
        say(`Location: ${url.href} [following]`);
        continue;
      }
      return { res, url };
    }
    throw failed(8, "20 redirections exceeded.");
  };

  for (const given of args) {
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(given) ? given : `http://${given}`); } catch { say(`${given}: Invalid URL`); code ||= 1; continue; }
    let file = whole;
    if (!file) {
      // The name comes from the address as it was given, not from where it led.
      let base = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
      try { base = decodeURIComponent(base).replace(/\//g, "%2F"); } catch { /* as it is */ }
      if (base === "" || base === "." || base === "..") base = "index.html";
      base += url.search;
      base = base.replace(/\//g, "%2F");
      file = o.P === undefined ? base : path.join(o.P, base);
      if (!o.c) for (let n = 1, plain = file; fs.existsSync(file); n++) file = `${plain}.${n}`;
    }
    let have = 0;
    if (o.c && file !== "-") try { have = fs.statSync(file).size; } catch { /* a new one */ }
    let got = 0, started = false;
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        ({ res } = await request(url, started ? have + got : have));
        const status = res.statusCode;
        say(`HTTP request sent, awaiting response... ${status} ${res.statusMessage}`);
        if (status === 416 && have && !started) { res.resume(); say("The file is already fully retrieved; nothing to do."); break; }
        if (status >= 400 || status < 200) { res.resume(); say(`ERROR ${status}: ${res.statusMessage}.`); code = 8; break; }
        // A server that sends the whole file again, when asked for the rest of it.
        const again = status !== 206 && (have || got);
        if (again && !started && Number(res.headers["content-length"]) <= have) { res.destroy(); say("The file is already fully retrieved; nothing to do."); break; }
        if (again && started && (file === "-" || whole)) throw failed(4, "the connection broke, and the server can't send just the rest");
        if (file !== "-") {
          if (!whole && o.P !== undefined) fs.mkdirSync(o.P, { recursive: true });
          if (!whole) { if (fd !== null) fs.closeSync(fd); fd = fs.openSync(file, status === 206 ? "a" : "w"); }
          else if (fd === null) fd = fs.openSync(file, status === 206 ? "a" : "w");
          else if (status !== 206 && again) fs.ftruncateSync(fd, 0);
        }
        if (again) { have = 0; got = 0; }
        started = true;
        const before = got;
        say(`Saving to: '${file === "-" ? "STDOUT" : file}'`);
        for await (const c of res) {
          got += c.length;
          if (file === "-") await out(c); else fs.writeSync(fd, c);
        }
        const length = res.headers["content-length"];
        if (!res.complete || (length !== undefined && got - before < Number(length))) throw Object.assign(new Error("Connection closed."), { code: "ECONNRESET" });
        say(`'${file === "-" ? "-" : file}' saved [${got}]`);
        break;
      } catch (e) {
        if (e.fail) { say(e.message); code = e.code; break; }
        if (e.syscall === "open" || e.syscall === "write" || e.syscall === "mkdir") { say(`${file}: ${reason(e)}`); code = 3; break; }
        if (/CERT|SSL|TLS/.test(e.code ?? "")) { say(e.message); code = 5; break; }
        const what = e.code === "ECONNREFUSED" ? "Connection refused." : e.code === "ENOTFOUND" ? `unable to resolve host address '${url.hostname}'`
          : inTab && e.code !== "ETIMEDOUT" && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname) ? `the browser didn't let it reach ${url.host}` : e.message;
        say(`${url.host}: ${what}`);
        // What can't get better isn't tried again.
        if (attempt >= tries || e.code === "ECONNREFUSED" || e.code === "ENOTFOUND") { code = 4; break; }
        await pause(Math.min(attempt, 10) * 1000);
      }
    }
  }
  if (fd !== null) fs.closeSync(fd);
  return code;
});
