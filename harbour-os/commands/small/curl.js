// Page: harbour-os/commands.md, "curl". The original's options and exit codes, on Node's own http, so that it goes the
// way every program's requests go (lib/for-node.cjs).
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { inTab } from "../lib/here.js";
import path from "node:path";
import zlib from "node:zlib";
import { randomBytes } from "node:crypto";
import { out, flush, err, exit, setName, readAll } from "../lib/cli.js";

setName("curl");
const VERSION = "8.5.0";
const ZSTD = typeof zlib.createZstdDecompress === "function";
const TRY = "curl: try 'curl --help' or 'curl --manual' for more information\n";

/** Ends everything: something is wrong with what was asked. */
class Usage extends Error {
  constructor(text, code = 2) { super(text); this.code = code; }
}
/** Ends one transfer, with the original's number and words. */
class Failed extends Error {
  constructor(code, text) { super(text); this.code = code; }
}
const unknown = (name) => new Usage(`curl: option ${name}: is unknown`);
const badly = (name, what = "is badly used here") => new Usage(`curl: option ${name}: ${what}`);

// ---- options ----
const SHORT = { X: "request", H: "header", A: "user-agent", e: "referer", u: "user", b: "cookie", d: "data", G: "get", T: "upload-file", F: "form", o: "output", O: "remote-name", i: "include", I: "head", D: "dump-header", s: "silent", S: "show-error", v: "verbose", N: "no-buffer", w: "write-out", L: "location", f: "fail", m: "max-time", q: "disable", V: "version" };
const FLAGS = new Set("get remote-name include head silent show-error verbose no-buffer location fail fail-with-body compressed disable version help".split(" "));
const VALUES = new Set("request header user-agent referer user cookie data data-raw data-binary data-urlencode json upload-file form output dump-header write-out max-redirs max-time connect-timeout retry retry-delay unix-socket url".split(" "));
/** What `-w` can say. */
const VARIABLES = ["http_code", "content_type", "size_download", "time_total", "url_effective", "redirect_url", "num_redirects", "header_json"];

const cfg = {
  headers: [], data: [], forms: [], urls: [], targets: [], uploads: [], cookies: [], cookieFiles: [],
  method: null, agent: null, referer: null, user: null, writeOut: null, dump: null, socket: null,
  get: false, include: false, head: false, silent: false, showError: false, verbose: false, location: false,
  fail: false, failWithBody: false, compressed: false, json: false,
  maxRedirs: 50, maxTime: 0, connectTimeout: 0, retry: 0, retryDelay: 0,
};

let stdinData = null;
const stdin = async () => (stdinData === null ? (stdinData = await readAll("-")) : Buffer.alloc(0));
/** What `@FILE` or `@-` names. */
async function from(file, option) {
  if (file === "-") return stdin();
  try { return fs.readFileSync(file); } catch { throw new Usage(`curl: option ${option}: error encountered when reading a file`, 26); }
}
const linesOf = (bytes) => bytes.toString("utf8").split(/\r?\n/).filter(Boolean);
const withoutBreaks = (bytes) => Buffer.from(bytes.toString("latin1").replace(/[\r\n\0]/g, ""), "latin1");
/** As curl_easy_escape does it, with a space as `+`, which `--data-urlencode` does. */
const escape = (bytes) => Array.from(bytes, (b) => {
  const c = String.fromCharCode(b);
  return /[A-Za-z0-9\-._~]/.test(c) ? c : c === " " ? "+" : `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
}).join("");

const number = (text, option) => {
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(text)) throw badly(option, "expected a proper numerical parameter");
  return Number(text);
};
const whole = (text, option) => {
  if (!/^\d+$/.test(text)) throw badly(option, "expected a proper numerical parameter");
  return Number(text);
};

async function set(name, value, option) {
  switch (name) {
    case "url": cfg.urls.push(value); break;
    case "request": cfg.method = value; break;
    case "header":
      if (value.startsWith("@")) cfg.headers.push(...linesOf(await from(value.slice(1), option)));
      else cfg.headers.push(value);
      break;
    case "user-agent": cfg.agent = value; break;
    case "referer":
      if (value.includes(";auto")) throw badly(option, "';auto' is not supported by Harbour's curl");
      cfg.referer = value;
      break;
    case "user": cfg.user = value; break;
    case "cookie": (value.includes("=") ? cfg.cookies : cfg.cookieFiles).push(value); break;
    case "data": cfg.data.push(value.startsWith("@") ? withoutBreaks(await from(value.slice(1), option)) : Buffer.from(value)); break;
    case "data-raw": cfg.data.push(Buffer.from(value)); break;
    case "data-binary": cfg.data.push(value.startsWith("@") ? await from(value.slice(1), option) : Buffer.from(value)); break;
    case "data-urlencode": {
      // CONTENT, =CONTENT, NAME=CONTENT, @FILE or NAME@FILE
      const eq = value.indexOf("=");
      const at = eq < 0 ? value.indexOf("@") : -1;
      const key = eq >= 0 ? value.slice(0, eq) : at >= 0 ? value.slice(0, at) : "";
      const what = at >= 0 ? await from(value.slice(at + 1), option) : Buffer.from(value.slice(eq + 1));
      cfg.data.push(Buffer.from((key ? `${key}=` : "") + escape(what)));
      break;
    }
    case "json":
      cfg.json = true;
      cfg.data.push(Object.assign(value.startsWith("@") ? await from(value.slice(1), option) : Buffer.from(value), { joined: true }));
      break;
    case "get": cfg.get = true; break;
    case "upload-file": cfg.uploads.push(value); break;
    case "form": cfg.forms.push(await formPart(value, option)); break;
    case "output": cfg.targets.push({ file: value }); break;
    case "remote-name": cfg.targets.push({ remote: true }); break;
    case "include": cfg.include = true; break;
    case "head": cfg.head = true; break;
    case "dump-header": cfg.dump = value; break;
    case "silent": cfg.silent = true; break;
    case "show-error": cfg.showError = true; break;
    case "verbose": cfg.verbose = true; break;
    case "no-buffer": break; // what comes is always written as it comes
    case "write-out": {
      let format = value;
      if (value.startsWith("@")) format = withoutBreaks(await from(value.slice(1), option)).toString("utf8");
      for (const m of format.matchAll(/%%|%\{([^}]*)\}|%(header|output|time)\{/g)) {
        if (m[1] !== undefined && !VARIABLES.includes(m[1])) throw unknown(`%{${m[1]}}`);
        if (m[2]) throw unknown(`%${m[2]}{}`);
      }
      cfg.writeOut = format;
      break;
    }
    case "location": cfg.location = true; break;
    case "max-redirs": cfg.maxRedirs = value === "-1" ? Infinity : whole(value, option); break;
    case "fail": cfg.fail = true; break;
    case "fail-with-body": cfg.failWithBody = true; break;
    case "max-time": cfg.maxTime = number(value, option); break;
    case "connect-timeout": cfg.connectTimeout = number(value, option); break;
    case "retry": cfg.retry = whole(value, option); break;
    case "retry-delay": cfg.retryDelay = whole(value, option); break;
    case "compressed": cfg.compressed = true; break;
    case "unix-socket": cfg.socket = value; break;
    case "disable": break; // only counts as the first argument, see main
    case "version": cfg.version = true; break;
    case "help": cfg.help = true; break;
  }
}

async function arguments_(argv) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { cfg.urls.push(...argv.slice(i + 1)); break; }
    if (a.length < 2 || a[0] !== "-") { cfg.urls.push(a); continue; }
    const value = () => {
      if (i + 1 >= argv.length) throw badly(a, "requires parameter");
      return argv[++i];
    };
    if (a.startsWith("--")) {
      const name = a.slice(2);
      if (FLAGS.has(name)) await set(name, true, a);
      else if (VALUES.has(name)) await set(name, value(), a);
      else throw unknown(a);
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const name = SHORT[a[j]];
      if (!name) throw unknown(`-${a[j]}`);
      if (FLAGS.has(name)) { await set(name, true, `-${a[j]}`); continue; }
      await set(name, a.slice(j + 1) || value(), `-${a[j]}`);
      break;
    }
  }
}

/** The person's `.curlrc`, which the original reads unless `-q` is the first argument. */
async function curlrc() {
  const places = [[process.env.CURL_HOME, ".curlrc"], [process.env.XDG_CONFIG_HOME, "curlrc"], [process.env.HOME, ".curlrc"]];
  let text = null, file;
  for (const [folder, name] of places) {
    if (!folder) continue;
    try { text = fs.readFileSync((file = path.join(folder, name)), "utf8"); break; } catch { /* not this one */ }
  }
  if (text === null) return;
  for (const [at, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [, option, rest = ""] = /^([^\s=:]+)(?:\s*[=:]\s*|\s+)?(.*)$/.exec(line) ?? [null, line];
    const quoted = /^"((?:\\.|[^"\\])*)"/.exec(rest);
    const value = quoted ? quoted[1].replace(/\\(.)/g, (_, c) => ({ t: "\t", n: "\n", r: "\r", v: "\v" })[c] ?? c) : rest.split(/\s/)[0];
    const words = option.startsWith("-") ? [option] : [`--${option}`];
    const name = words[0].startsWith("--") ? words[0].slice(2) : SHORT[words[0][1]];
    if (VALUES.has(name)) words.push(value);
    try { await arguments_(words); } catch (e) {
      if (!(e instanceof Usage)) throw e;
      throw new Usage(`${e.message} (line ${at + 1} of ${file})`, e.code);
    }
  }
}

// ---- forms ----
const TYPES = { gif: "image/gif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", svg: "image/svg+xml", txt: "text/plain", htm: "text/html", html: "text/html", pdf: "application/pdf", xml: "application/xml" };

/** `name=value`, `name=@file` or `name=<file`, with `;type=` and `;filename=`. */
async function formPart(spec, option) {
  const eq = spec.indexOf("=");
  if (eq < 0) throw badly(option);
  const name = spec.slice(0, eq);
  let rest = spec.slice(eq + 1);
  const kind = rest[0] === "@" || rest[0] === "<" ? rest[0] : "";
  rest = rest.slice(kind.length);
  let value;
  const quoted = /^"((?:\\["\\]|[^"])*)"/.exec(rest);
  if (quoted) { value = quoted[1].replace(/\\(["\\])/g, "$1"); rest = rest.slice(quoted[0].length); }
  else {
    const end = rest.indexOf(";");
    value = end < 0 ? rest : rest.slice(0, end);
    rest = end < 0 ? "" : rest.slice(end);
  }
  let type = null, filename = null;
  for (const [whole_, key, said] of rest.matchAll(/;\s*(?:([a-z]+)=("(?:\\.|[^"])*"|[^;]*)|[^;]*)/g)) {
    if (key === undefined) {
      if (whole_ !== ";") err(`Warning: skip unknown form field: ${whole_.slice(1).trim()}\n`);
      continue;
    }
    const given = said.replace(/^"(.*)"$/, "$1");
    if (key === "type") type = given;
    else if (key === "filename") filename = given;
    else throw badly(option, `';${key}=' is not supported by Harbour's curl`);
  }
  if (kind === "@" && value.includes(",")) throw badly(option, "several files in one field are not supported by Harbour's curl");
  let data = Buffer.from(value);
  if (kind) {
    if (value === "-") data = await stdin();
    else try { data = fs.readFileSync(value); } catch { throw new Usage(`curl: option ${option}: error encountered when reading a file`, 26); }
  }
  if (kind === "@") {
    filename ??= value === "-" ? "-" : path.basename(value);
    type ??= TYPES[path.extname(filename).slice(1).toLowerCase()] ?? (value === "-" ? null : "application/octet-stream");
  }
  return { name, data, type, filename };
}

function multipart(boundary) {
  const safe = (s) => s.replace(/["\\]/g, "\\$&");
  const all = [];
  for (const { name, data, type, filename } of cfg.forms) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${safe(name)}"`;
    if (filename !== null) head += `; filename="${safe(filename)}"`;
    if (type) head += `\r\nContent-Type: ${type}`;
    all.push(Buffer.from(`${head}\r\n\r\n`), data, Buffer.from("\r\n"));
  }
  all.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(all);
}

// ---- addresses ----
const malformed = (why) => new Failed(3, `URL rejected: ${why}`);

function address(text) {
  if (/[\x00-\x20\x7f]/.test(text)) throw malformed("Malformed input to a URL function");
  const given = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text);
  const scheme = given ? given[1].toLowerCase() : "http";
  const rest = (given ? text.slice(given[0].length) : text).replace(/#.*$/, "");
  if (scheme !== "http" && scheme !== "https") throw new Failed(1, `Protocol "${scheme}" not supported or disabled in libcurl`);
  let [, authority, target] = /^([^/?]*)(.*)$/s.exec(rest);
  let user = null;
  const at = authority.lastIndexOf("@");
  if (at >= 0) { user = authority.slice(0, at); authority = authority.slice(at + 1); }
  const parts = authority.startsWith("[") ? /^(\[[0-9a-fA-F:.]+(?:%[\w.-]+)?\])(?::(.*))?$/.exec(authority) : /^([^:]*)(?::(.*))?$/.exec(authority);
  if (!parts) {
    if (!authority.includes("]")) throw new Failed(3, `bad range specification in URL position ${text.indexOf("[") + 2}:`);
    throw malformed("Bad IPv6 address");
  }
  const [, host, portText] = parts;
  if (!host) throw malformed("No host part in the URL");
  // The original makes several addresses of `{a,b}` and `[1-3]`.
  if (/[{}]/.test(host + target) || /[[\]]/.test(target)) throw new Failed(3, "[globbing] Harbour's curl doesn't expand {} or [] in an address; write %7B %7D %5B %5D for the characters themselves");
  if (!host.startsWith("[") && /[<>"'`\\^|{}[\]]/.test(host)) throw malformed("Bad hostname");
  if (portText && (!/^\d+$/.test(portText) || Number(portText) > 65535)) throw malformed("Port number was not a decimal number between 0 and 65535");
  const usual = scheme === "https" ? 443 : 80;
  const port = portText ? Number(portText) : usual;
  const query = target.indexOf("?");
  let route = query < 0 ? target : target.slice(0, query);
  const search = query < 0 ? "" : target.slice(query);
  if (route) {
    const kept = [];
    const pieces = route.split("/").slice(1);
    for (const [i, piece] of pieces.entries()) {
      if (piece === "." || piece === "..") {
        if (piece === "..") kept.pop();
        if (i === pieces.length - 1) kept.push("");
      } else kept.push(piece);
    }
    route = `/${kept.join("/")}`;
  }
  const bytes = (s) => Buffer.from(s).toString("latin1");
  route = bytes(route).replace(/[\x80-\xff]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  const authorityShown = host + (port === usual ? "" : `:${port}`);
  return {
    scheme, host, port, user, hostname: host.replace(/^\[|\]$/g, "").replace("%25", "%"),
    hostHeader: authorityShown,
    path: (route || "/") + bytes(search),
    route,
    url: `${scheme}://${user === null ? "" : `${user}@`}${host}${portText ? `:${port}` : ""}${Buffer.from((route || "/") + bytes(search), "latin1").toString("utf8")}`,
  };
}

// ---- cookies from a file ----
function readCookies(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return []; }
  const all = [];
  for (let line of text.split(/\r?\n/)) {
    if (line.startsWith("#HttpOnly_")) line = line.slice(10);
    else if (line.startsWith("#") || !line.trim()) continue;
    const f = line.split("\t");
    if (f.length >= 7) all.push({ domain: f[0].replace(/^\./, "").toLowerCase(), subdomains: f[1] === "TRUE", path: f[2], secure: f[3] === "TRUE", expires: Number(f[4]), name: f[5], value: f[6] });
    else if (/^set-cookie:/i.test(line)) all.push(setCookie(line.slice(11), null));
  }
  return all.filter(Boolean);
}
function setCookie(text, at) {
  const [pair, ...attributes] = text.split(";");
  const eq = pair.indexOf("=");
  if (eq < 1) return null;
  const c = { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim(), domain: at?.hostname.toLowerCase() ?? "", subdomains: false, path: at ? at.route.replace(/\/[^/]*$/, "") || "/" : "/", secure: false, expires: 0 };
  for (const one of attributes) {
    const [key, value = ""] = one.split("=").map((s) => s.trim());
    switch (key.toLowerCase()) {
      case "domain": {
        const domain = value.replace(/^\./, "").toLowerCase();
        if (at && domain !== c.domain && !c.domain.endsWith(`.${domain}`)) return null;
        c.domain = domain; c.subdomains = true;
        break;
      }
      case "path": if (value.startsWith("/")) c.path = value; break;
      case "secure": c.secure = true; break;
      case "expires": if (!c.maxAge) c.expires = Math.floor(Date.parse(value) / 1000) || 0; break;
      case "max-age": c.maxAge = true; c.expires = Number(value) > 0 ? Math.floor(Date.now() / 1000) + Number(value) : 1; break;
    }
  }
  return c;
}
const cookiesFor = (jar, to) => jar.toReversed().sort((a, b) => b.path.length - a.path.length).filter((c) => {
  const host = to.hostname.toLowerCase(), route = to.route || "/";
  return (!c.domain || host === c.domain || (c.subdomains && host.endsWith(`.${c.domain}`))) &&
    (route === c.path || route.startsWith(c.path.endsWith("/") ? c.path : `${c.path}/`)) &&
    (!c.secure || to.scheme === "https" || host === "localhost" || host === "127.0.0.1") &&
    (!c.expires || c.expires > Date.now() / 1000);
}).map((c) => `${c.name}=${c.value}`);

// ---- one request ----
const latin = (s) => Buffer.from(s).toString("latin1");

/** The headers, in the original's order, as [name, value]. */
function headersFor(to, { body, type, jar, elsewhere }) {
  const own = [];
  for (const line of cfg.headers) {
    const m = /^([^:;]+?)\s*(?::\s*(.*?)\s*|(;)\s*)$/s.exec(line);
    if (!m) continue; // the original sends nothing for a line without a colon either
    const [, name, value, bare] = m;
    if (elsewhere && /^(authorization|cookie|host)$/i.test(name)) continue;
    own.push({ name, value: bare ? "" : value === "" ? null : value });
  }
  if (cfg.json) for (const name of ["Content-Type", "Accept"]) if (!own.some((h) => h.name.toLowerCase() === name.toLowerCase())) own.push({ name, value: "application/json" });
  const has = (name) => own.find((h) => h.name.toLowerCase() === name.toLowerCase());
  const all = [];
  const usual = (name, value) => { if (!has(name)) all.push([name, value]); };

  all.push(["Host", has("Host")?.value ?? to.hostHeader]);
  const credentials = cfg.user ?? (to.user === null ? null : decodeURIComponent(to.user));
  if (credentials !== null && !elsewhere) usual("Authorization", `Basic ${Buffer.from(credentials.includes(":") ? credentials : `${credentials}:`).toString("base64")}`);
  if (cfg.agent !== "") usual("User-Agent", cfg.agent ?? `curl/${VERSION}`);
  usual("Accept", "*/*");
  if (cfg.compressed) usual("Accept-Encoding", `deflate, gzip, br${ZSTD ? ", zstd" : ""}`);
  if (cfg.referer) usual("Referer", cfg.referer);
  const cookies = [...cookiesFor(jar, to), ...(cfg.cookies.length ? [cfg.cookies.join(";")] : [])];
  if (cookies.length) usual("Cookie", cookies.join("; "));
  for (const h of own) if (h.value !== null && h.name.toLowerCase() !== "host") all.push([h.name, h.value]);
  if (body) {
    if (body.length === null) usual("Transfer-Encoding", "chunked");
    else usual("Content-Length", String(body.length));
    if (cfg.forms.length && has("Content-Type")?.value) all.find(([n]) => n.toLowerCase() === "content-type")[1] += `; boundary=${body.boundary}`;
    else if (type) usual("Content-Type", type);
  }
  return all;
}

/** Sends one request, and hands the answer on once its head is there. */
function send(to, method, headers, body, clock) {
  return new Promise((ok, fail) => {
    const started = Date.now();
    let connected = false;
    let joined = false; // the line is there, and the two may not have agreed on how to encrypt yet
    let connectTimer;
    let answered = null;
    let timedOut = null;
    let req;
    try {
      req = (to.scheme === "https" ? https : http).request({ method, hostname: to.hostname, port: to.port, path: to.path, setHost: false, agent: false, ...(cfg.socket && { socketPath: cfg.socket }) });
      const grouped = new Map();
      for (const [name, value] of headers) {
        const key = name.toLowerCase();
        if (!grouped.has(key)) grouped.set(key, [name, []]);
        grouped.get(key)[1].push(latin(value));
      }
      for (const name of ["connection", "content-length", "transfer-encoding"]) req.removeHeader(name);
      for (const [name, values] of grouped.values()) req.setHeader(name, values.length > 1 ? values : values[0]);
    } catch (e) {
      req?.destroy();
      fail(new Failed(e.code === "ERR_INVALID_HTTP_TOKEN" || e.code === "ERR_INVALID_CHAR" ? 43 : 3, e.message));
      return;
    }
    const stop = (why) => { timedOut = why; (answered?.res ?? req).destroy(); if (answered) req.destroy(); else fail(new Failed(28, why())); };
    const passed = () => Math.round(Date.now() - clock.from);
    if (cfg.maxTime) clock.timer = setTimeout(() => {
      clock.late = true;
      stop(() => (connected ? `Operation timed out after ${passed()} milliseconds with ${clock.got}${clock.expected === null ? " bytes" : ` out of ${clock.expected} bytes`} received` : `Connection timed out after ${passed()} milliseconds`));
    }, Math.max(1, cfg.maxTime * 1000 - (Date.now() - clock.from)));
    if (cfg.connectTimeout) connectTimer = setTimeout(() => stop(() => (joined && to.scheme === "https" ? "SSL connection timeout" : `Connection timed out after ${Date.now() - started} milliseconds`)), cfg.connectTimeout * 1000);
    // In a tab, a line to another site counts as open at once, and the browser says nothing until the answer begins.
    // So there the time to connect is the time until then.
    const unseen = inTab && !cfg.socket && !/^(localhost|127\.\d+\.\d+\.\d+|::1|0\.0\.0\.0)$|\.localhost$/i.test(to.hostname);
    const through = () => {
      connected = true;
      if (!unseen) clearTimeout(connectTimer);
    };
    req.on("socket", (socket) => {
      const hello = () => {
        through();
        if (cfg.verbose) err(`* Connected to ${to.hostname} (${socket.remoteAddress ?? cfg.socket ?? to.hostname}) port ${to.port}\n`);
        if (cfg.verbose) err(`> ${method} ${Buffer.from(to.path, "latin1")} HTTP/1.1\r\n${headers.map(([n, v]) => `> ${n}: ${v}\r\n`).join("")}> \r\n`);
      };
      socket.once("connect", () => { joined = true; });
      if (socket.connecting) socket.once(to.scheme === "https" ? "secureConnect" : "connect", hello);
      else hello();
    });
    req.on("response", (res) => {
      through();
      clearTimeout(connectTimer);
      answered = { res, timedOut: () => timedOut };
      ok(answered);
    });
    // After the head, what goes wrong is heard by whoever reads the body.
    req.on("error", (e) => {
      clearTimeout(connectTimer);
      if (!answered) fail(timedOut ? new Failed(28, timedOut()) : whatWentWrong(e, to, Date.now() - started));
    });
    if (cfg.verbose) err(`*   Trying ${cfg.socket ?? `${to.hostname}:${to.port}`}...\n`);
    if (body?.stream) body.stream().on("error", () => req.destroy(Object.assign(new Error("read"), { code: "HARBOUR_READ" }))).pipe(req);
    else req.end(body?.bytes);
  });
}

function whatWentWrong(e, to, after) {
  const code = e.code ?? e.errors?.[0]?.code ?? e.cause?.code ?? "";
  const at = `${to.hostname} port ${to.port}`;
  if (code === "ERR_HARBOUR_RELAY") return new Failed(7, e.message);
  if (code === "HARBOUR_READ") return new Failed(26, "Failed to open/read local data from file/application");
  // In a browser, a site that doesn't answer web pages can't be told from one that isn't there.
  const local = /^(localhost|127\.\d+\.\d+\.\d+|::1|0\.0\.0\.0)$|\.localhost$/i.test(to.hostname);
  if (inTab && !cfg.socket && !local) return new Failed(7, `Failed to connect to ${at}: the browser didn't let it reach this site. A site has to allow requests from web pages (or it can't be reached at all)`);
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "EAI_FAIL") return new Failed(6, `Could not resolve host: ${to.hostname}`);
  if (/^(ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EADDRNOTAVAIL|ETIMEDOUT|EACCES|ENOENT|ENOTSOCK|EPERM)$/.test(code)) return new Failed(7, `Failed to connect to ${at} after ${after} ms: Couldn't connect to server`);
  if (/CERT|SELF_SIGNED|UNABLE_TO|ALTNAME/.test(code)) return new Failed(60, `SSL certificate problem: ${e.message}`);
  if (/^(EPROTO|ERR_SSL|ERR_TLS)/.test(code)) return new Failed(35, e.message.trim());
  if (code.startsWith("HPE_")) return code === "HPE_INVALID_CONSTANT" ? new Failed(1, "Received HTTP/0.9 when not allowed") : new Failed(8, "Weird server reply");
  if (code === "ECONNRESET" && e.message === "socket hang up") return new Failed(52, "Empty reply from server");
  if (code === "ECONNRESET" || code === "EPIPE") return new Failed(56, "Recv failure: Connection reset by peer");
  return new Failed(7, `Failed to connect to ${at}: ${e.message}`);
}

// ---- where it goes ----
/** Standard output, or a file that is made when there is something to put into it. */
function destination(file) {
  if (file === null || file === "-") return { write: (b) => { out(b); flush(); return out(""); }, done() {} };
  let fd = null;
  const open = () => {
    if (fd !== null) return;
    try { fd = fs.openSync(file, "w"); } catch { throw new Failed(23, "Failure writing output to destination"); }
  };
  return {
    write(b) {
      open();
      try { for (let at = 0; at < b.length;) at += fs.writeSync(fd, b, at); } catch { throw new Failed(23, "Failure writing output to destination"); }
      return null;
    },
    done(empty) { if (empty) open(); if (fd !== null) fs.closeSync(fd); fd = null; },
  };
}

const DECODERS = { gzip: () => zlib.createGunzip(), "x-gzip": () => zlib.createGunzip(), deflate: () => zlib.createInflate(), br: () => zlib.createBrotliDecompress(), ...(ZSTD && { zstd: () => zlib.createZstdDecompress() }) };

/** Reads the body, and writes it to `to`, or nowhere if that is null. */
async function body(answer, to, clock, method) {
  const { res } = answer;
  const length = res.headers["content-length"];
  const none = method === "HEAD" || res.statusCode === 204 || res.statusCode === 304;
  clock.expected = length !== undefined && !none ? Number(length) : null;
  const encoding = cfg.compressed && !none && res.headers["content-encoding"]?.trim().toLowerCase();
  if (encoding && encoding !== "identity" && !DECODERS[encoding]) throw new Failed(61, `Unrecognized content encoding type. libcurl understands deflate, gzip, br${ZSTD ? ", zstd" : ""} content encodings.`);
  const cut = () => new Failed(...(answer.timedOut() ? [28, answer.timedOut()()] : [18, clock.expected === null ? "transfer closed with outstanding read data remaining" : `transfer closed with ${clock.expected - clock.got} bytes remaining to read`]));
  async function* wire() {
    try {
      for await (const chunk of res) { clock.got += chunk.length; yield chunk; }
    } catch { throw cut(); }
    if (!res.complete) throw cut();
  }
  let source = wire();
  if (encoding && DECODERS[encoding]) {
    const decoder = DECODERS[encoding]();
    let broke = null;
    const raw = source;
    (async () => {
      for await (const chunk of raw) if (!decoder.write(chunk)) await new Promise((ok) => decoder.once("drain", ok));
      if (clock.got) decoder.end();
      else decoder.destroy();
    })().catch((e) => { broke = e; decoder.destroy(e); });
    source = (async function* () {
      try { yield* decoder; } catch (e) {
        if (broke) throw broke;
        if (clock.got) throw new Failed(61, `Error while processing content unencoding: ${e.message}`);
      }
    })();
  }
  for await (const chunk of source) if (to) await to.write(chunk);
}

// ---- -w ----
function writeOut(info) {
  const json = () => {
    const all = new Map();
    for (let i = 0; i < info.raw.length; i += 2) {
      const name = info.raw[i].toLowerCase();
      if (!all.has(name)) all.set(name, []);
      all.get(name).push(Buffer.from(info.raw[i + 1], "latin1").toString("utf8"));
    }
    return `{${[...all].map(([name, values]) => `${JSON.stringify(name)}:${JSON.stringify(values)}`).join(",\n")}\n}`;
  };
  const values = {
    http_code: () => String(info.code).padStart(3, "0"), content_type: () => info.type, size_download: () => String(info.size),
    time_total: () => ((Date.now() - info.from) / 1000).toFixed(6), url_effective: () => info.url, redirect_url: () => info.redirect,
    num_redirects: () => String(info.redirects), header_json: json,
  };
  out(cfg.writeOut.replace(/%%|%\{([^}]*)\}|\\([ntr\\])/g, (all, name, letter) =>
    (all === "%%" ? "%" : name !== undefined ? values[name]() : { n: "\n", t: "\t", r: "\r", "\\": "\\" }[letter])));
  flush();
}

// ---- one address ----
function requestBody(upload) {
  if (cfg.forms.length) {
    const boundary = `------------------------${Array.from(randomBytes(22), (b) => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[b % 62]).join("")}`;
    const bytes = multipart(boundary);
    return { bytes, length: bytes.length, boundary, type: `multipart/form-data; boundary=${boundary}` };
  }
  if (upload !== undefined) {
    if (upload === "-" || upload === ".") {
      let used = false;
      return { length: null, stream: () => { if (used) throw new Failed(65, "necessary data rewind wasn't possible"); used = true; return process.stdin; } };
    }
    let size;
    try {
      const stat = fs.statSync(upload);
      if (!stat.isFile()) throw new Error("not a file");
      fs.accessSync(upload, fs.constants.R_OK);
      size = stat.size;
    } catch { throw new Usage(`curl: Can't open '${upload}'\n${TRY}curl: (26) Failed to open/read local data from file/application`, 26); }
    return { length: size, stream: () => fs.createReadStream(upload) };
  }
  if (!cfg.data.length) return null;
  // What `--json` adds is joined on without the `&` that stands before the others.
  const bytes = Buffer.concat(cfg.data.flatMap((d, i) => (i && !d.joined ? [Buffer.from("&"), d] : [d])));
  return { bytes, length: bytes.length, type: "application/x-www-form-urlencoded" };
}

async function attempt(text, target, upload, info) {
  let to = address(text);
  let data = requestBody(upload);
  if (cfg.get && data && !cfg.forms.length && upload === undefined) {
    const query = data.bytes.toString("latin1");
    if (query) {
      to = address(to.url.replace(/^([a-z]+:\/\/[^/?]*)(\?|$)/i, "$1/$2") + (to.path.includes("?") ? "&" : "?") + Buffer.from(query, "latin1").toString("utf8"));
    }
    data = null;
  }
  let kind = cfg.head ? "HEAD" : data ? (upload !== undefined ? "PUT" : "POST") : "GET";
  if (upload !== undefined && upload !== "-" && upload !== "." && /^[^?]*\/$|^([a-z]+:\/\/)?[^/?]*$/i.test(text)) {
    to = address(to.url.replace(/^([^?]*?)\/?(\?.*)?$/, (_, head, query = "") => `${head}/${encodeURIComponent(path.basename(upload))}${query}`));
  }
  info.url = to.url;
  const first = to;
  const remote = target?.remote ? first.route.split("/").filter(Boolean).pop() : null;
  if (target?.remote && !remote) throw new Failed(23, "Failed writing received data to disk/application");
  const engine = cfg.cookieFiles.length > 0;
  const jar = cfg.cookieFiles.flatMap((f) => (f ? readCookies(f) : []));
  const clock = { from: Date.now(), timer: null, got: 0, expected: null };
  let sink = null, dump = null;
  try {
    if (cfg.dump !== null) dump = destination(cfg.dump);
    for (;;) {
      info.url = to.url;
      const method = cfg.method ?? kind;
      const elsewhere = to.scheme !== first.scheme || to.hostname !== first.hostname || to.port !== first.port;
      const headers = headersFor(to, { body: data, type: data?.type, jar, elsewhere });
      clock.got = 0; clock.expected = null;
      const answer = await send(to, method, headers, data, clock);
      const { res } = answer;
      info.code = res.statusCode;
      info.raw = res.rawHeaders;
      info.type = res.headers["content-type"] ? Buffer.from(res.headers["content-type"], "latin1").toString("utf8") : "";
      info.retryAfter = Number(res.headers["retry-after"]) || 0;
      if (engine) for (const line of res.headers["set-cookie"] ?? []) {
        const c = setCookie(line, to);
        if (!c) continue;
        const old = jar.findIndex((o) => o.name === c.name && o.domain === c.domain && o.path === c.path);
        if (old >= 0) jar.splice(old, 1);
        jar.push(c);
      }

      let next = null;
      const location = res.statusCode >= 300 && res.statusCode < 400 ? res.headers.location : undefined;
      if (location !== undefined) {
        const place = Buffer.from(location, "latin1").toString("utf8").trim().replaceAll(" ", "%20");
        const origin = `${to.scheme}://${to.hostHeader}`;
        next = /^[a-z][a-z0-9+.-]*:\/\//i.test(place) ? place
          : place.startsWith("//") ? `${to.scheme}:${place}`
            : place.startsWith("/") ? origin + place
              : place.startsWith("?") ? origin + (to.route || "/") + place
                : origin + (to.route || "/").replace(/[^/]*$/, "") + place;
        try { next = address(next).url; } catch { /* said as it is */ }
      }
      const follow = cfg.location && next !== null;

      const head = [`HTTP/${res.httpVersion} ${res.statusCode} ${res.statusMessage}\r\n`];
      for (let i = 0; i < res.rawHeaders.length; i += 2) head.push(`${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}\r\n`);
      head.push("\r\n");
      if (cfg.verbose) err(head.map((l) => `< ${Buffer.from(l, "latin1")}`).join(""));
      const failed = cfg.fail && res.statusCode >= 400;
      sink ??= destination(remote ?? target?.file ?? null);
      // The head is shown even where `-f` leaves out the body.
      for (const line of head) {
        const bytes = Buffer.from(line, "latin1");
        if (dump) await dump.write(bytes);
        if (cfg.include || cfg.head) await sink.write(bytes);
      }

      if (follow) {
        res.resume();
        await new Promise((ok) => res.on("end", ok).on("close", ok).on("error", ok));
        clearTimeout(clock.timer);
        if (info.redirects >= cfg.maxRedirs) { info.redirect = next; throw new Failed(47, `Maximum (${cfg.maxRedirs}) redirects followed`); }
        info.redirects += 1;
        if ((res.statusCode === 303 && kind !== "HEAD") || (kind === "POST" && (res.statusCode === 301 || res.statusCode === 302))) { kind = "GET"; data = null; }
        to = address(next);
        continue;
      }

      info.redirect = next ?? "";
      if (failed) {
        res.destroy();
        throw new Failed(22, `The requested URL returned error: ${res.statusCode}`);
      }
      await body(answer, sink, clock, method);
      info.size = clock.got;
      sink.done(true);
      if (cfg.failWithBody && res.statusCode >= 400) throw new Failed(22, `The requested URL returned error: ${res.statusCode}`);
      return;
    }
  } catch (e) {
    info.size = clock.got;
    throw e;
  } finally {
    clearTimeout(clock.timer);
    sink?.done(false);
    dump?.done(true);
  }
}

const RETRIED = new Set([408, 429, 500, 502, 503, 504]);

async function transfer(text, target, upload) {
  let left = cfg.retry;
  let wait = cfg.retryDelay || 1;
  for (;;) {
    const info = { from: Date.now(), url: text, code: 0, type: "", size: 0, redirect: "", redirects: 0, raw: [], retryAfter: 0 };
    let failure = null;
    try { await attempt(text, target, upload, info); } catch (e) {
      if (!(e instanceof Failed)) throw e;
      failure = e;
    }
    const say = () => { if (failure && (!cfg.silent || cfg.showError)) err(`curl: (${failure.code}) ${failure.message}\n`); };
    say();
    const why = failure?.code === 28 ? "timeout" : failure?.code === 6 ? "timeout" : RETRIED.has(info.code) && (!failure || failure.code === 22) ? "HTTP error" : null;
    if (why && left > 0 && upload !== "-" && upload !== ".") {
      const seconds = Math.max(wait, info.retryAfter);
      if (!cfg.silent) err(`Warning: Problem : ${why}. Will retry in ${seconds} seconds. ${left} ${left === 1 ? "retry" : "retries"} left.\n`);
      left -= 1;
      if (!cfg.retryDelay) wait = Math.min(wait * 2, 600);
      await new Promise((ok) => setTimeout(ok, seconds * 1000));
      continue;
    }
    if (cfg.writeOut !== null) writeOut(info);
    return failure?.code ?? 0;
  }
}

async function main(argv) {
  if (argv[0] !== "-q" && argv[0] !== "--disable") await curlrc();
  await arguments_(argv);
  if (cfg.version) {
    out(`curl ${VERSION} (Harbour OS)\nRelease-Date: 2023-12-06\nProtocols: http https\nFeatures: brotli libz SSL UnixSockets${ZSTD ? " zstd" : ""}\n`);
    return 0;
  }
  if (cfg.help) {
    out("curl: Harbour OS's own version of this command. It takes the usual options that are in common use, and says so when it can't do one.\n");
    return 0;
  }
  if (!cfg.urls.length) throw new Usage("curl: (2) no URL specified");
  const sends = [cfg.data.length && !cfg.get && "POST (-d, --data)", cfg.forms.length && "multipart formpost (-F, --form)", cfg.head && "HEAD (-I, --head)", cfg.uploads.length && "PUT (-T, --upload-file)"].filter(Boolean);
  if (sends.length > 1) throw new Usage(`Warning: You can only select one HTTP request method! You asked for both ${sends[0]} \nWarning: and ${sends[1]}.`);
  if (cfg.fail && cfg.failWithBody) throw badly("--fail-with-body");
  if (cfg.user !== null && !cfg.user.includes(":")) throw badly("-u", "Harbour's curl can't ask for a password; write NAME:PASSWORD");
  let code = 0;
  for (const [i, url] of cfg.urls.entries()) code = await transfer(url, cfg.targets[i], cfg.uploads[i]);
  return code;
}

// A reader that has gone is the original's 23, and not what the other commands end with.
process.stdout.removeAllListeners("error");
process.stdout.on("error", () => {
  if (!cfg.silent || cfg.showError) process.stderr.write("curl: (23) Failure writing output to destination\n");
  process.exit(23);
});

let code;
try {
  code = await main(process.argv.slice(2));
} catch (e) {
  if (e instanceof Usage) {
    // These are said even with -s.
    err(`${e.message}\n${e.message.includes(TRY) ? "" : TRY}`);
    code = e.code;
  } else {
    err(`curl: internal error: ${e?.stack ?? e}\n`);
    code = 2;
  }
}
exit(code);
