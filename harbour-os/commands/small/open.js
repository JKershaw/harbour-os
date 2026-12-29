// Page: harbour-os/commands.md, "open". A link goes to the runtime, which tells the desktop. A web page gets a window of
// its own, shown by a small server of ours, which is `open --harbour-serve FILE` in that window. All else opens in Files.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { run, out, err, note, Fail, reason, problem, status } from "../lib/cli.js";
import { ask } from "../lib/desktop.js";
import { start } from "../lib/spawn.js";

const name = path.basename(process.argv[1]) === "xdg-open" ? "xdg-open" : "open";
const BIN = fileURLToPath(new URL("../../bin/open", import.meta.url));
const PAGE = /\.(html|htm|svg)$/i;
const TYPES = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", svg: "image/svg+xml", css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", json: "application/json", map: "application/json",
  txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", xml: "text/xml; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm", pdf: "application/pdf",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm",
};

/** Shows the folder that the page is in, until the window is closed, which ends this program. */
function serve(file) {
  const folder = path.dirname(file), first = "/" + encodeURIComponent(path.basename(file));
  const server = http.createServer((req, res) => {
    const say = (code, text) => { res.writeHead(code, { "content-type": "text/plain; charset=utf-8" }); res.end(text + "\n"); };
    let asked;
    try { asked = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch { return say(400, "That address makes no sense."); }
    let at = path.join(folder, path.normalize("/" + asked));
    // The window starts at "/". A link from a page to "/" or "./" means the folder's own index, if it has one.
    if (asked === "/" && !(req.headers.referer && fs.existsSync(path.join(folder, "index.html")))) { res.writeHead(302, { location: first }); return res.end(); }
    let s;
    try {
      s = fs.statSync(at);
      if (s.isDirectory()) {
        if (!asked.endsWith("/")) { res.writeHead(301, { location: encodeURI(asked) + "/" }); return res.end(); }
        at = path.join(at, "index.html"); s = fs.statSync(at);
      }
    } catch { return say(404, `There is no ${asked} in this folder.`); }
    const head = { "content-type": TYPES[path.extname(at).slice(1).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store", "accept-ranges": "bytes" };
    // Sound and video ask for pieces.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    let from = 0, to = s.size - 1, code = 200;
    if (range && (range[1] || range[2])) {
      if (range[1]) { from = Number(range[1]); if (range[2]) to = Math.min(to, Number(range[2])); } else from = Math.max(0, s.size - Number(range[2]));
      if (from > to) { res.writeHead(416, { "content-range": `bytes */${s.size}` }); return res.end(); }
      code = 206; head["content-range"] = `bytes ${from}-${to}/${s.size}`;
    }
    head["content-length"] = to - from + 1;
    res.writeHead(code, head);
    if (req.method === "HEAD" || !s.size) return res.end();
    fs.createReadStream(at, { start: from, end: to }).on("error", () => res.destroy()).pipe(res);
  });
  const port = Number(process.env.PORT) || 0;
  const said = () => out(`Showing ${folder} on port ${server.address().port}\n`);
  // The port that the window was given may be taken: any free one does.
  server.once("error", () => server.listen(0, "127.0.0.1", said));
  server.listen(port, "127.0.0.1", said);
  return new Promise(() => {});
}

/** The runtime's own xdg-open, further along PATH. */
function theirs() {
  const mine = (() => { try { return fs.realpathSync(path.dirname(process.argv[1])); } catch { return ""; } })();
  return (process.env.PATH ?? "").split(":").map((d) => d && path.join(d, "xdg-open")).find((p) => {
    if (!p) return false;
    try { fs.accessSync(p, fs.constants.X_OK); return fs.realpathSync(path.dirname(p)) !== mine; } catch { return false; }
  });
}

const quoted = (s) => `'${s.replace(/'/g, "'\\''")}'`;

run(name, async (argv) => {
  if (argv[0] === "--harbour-serve") return serve(argv[1]);
  const dashes = argv.indexOf("--");
  const other = argv.slice(0, dashes < 0 ? undefined : dashes).find((a) => a.length > 1 && a[0] === "-");
  if (other) throw new Fail(`option '${other}' is not supported: open takes links, files and folders`, 1);
  const targets = argv.filter((a, i) => i !== dashes);
  if (!targets.length) throw new Fail(`usage: ${name} LINK|FILE|FOLDER...`, 1);
  let code = 0;
  for (let t of targets) {
    if (/^file:/i.test(t)) try { t = fileURLToPath(t); } catch (e) { problem(`${t}: ${e.message}`, 2); continue; }
    let s = null, why = null;
    try { s = fs.statSync(t); } catch (e) { why = e; }
    if (!s && /^[a-z][a-z0-9+.-]*:/i.test(t)) {
      const runtime = theirs();
      if (runtime) code = (await start(runtime, [t])) || code;
      else { err(`${name}: there is nothing here that opens links. The link is:\n`); out(t + "\n"); code = 3; }
      continue;
    }
    if (!s) { problem(`${t}: ${reason(why)}`, 2); continue; }
    const file = path.resolve(t), page = s.isFile() && PAGE.test(file);
    const answer = await ask(page
      ? { do: "open", line: `${quoted(BIN)} --harbour-serve ${quoted(file)}`, folder: path.dirname(file), title: path.basename(file), front: true }
      : { do: "show", path: file }, page ? "a window" : "Files");
    if (!answer.ok) { note(`${t}: ${answer.why || "the desktop couldn't open it"}`); code ||= 1; }
  }
  return status || code;
});
