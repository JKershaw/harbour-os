// Page: harbour-os/commands.md.
import { spawn } from "node:child_process";
import os from "node:os";
import { StringDecoder } from "node:string_decoder";
import { run, parse, Fail, chunks, integer, err, note, reason, flush, quote } from "../lib/cli.js";
run("xargs", async (argv) => {
  const { o, opts, args } = parse(argv, { short: "0n:I:P:d:rtL:a:s:xE:i::", long: { null: "0", "max-args:": "n", "replace::": "i", "max-procs:": "P", "delimiter:": "d", "no-run-if-empty": "r", verbose: "t", "max-lines:": "L", "arg-file:": "a", "max-chars:": "s", exit: "x", "eof:": "E" }, stopAtOperand: true });
  const replace = o.I ?? (o.i === true ? "{}" : o.i);
  // The last of -I, -n and -L wins.
  const limit = opts.map(([k]) => k).filter((k) => ["n", "L", "I", "i"].includes(k)).pop();
  const max = limit === "n" ? integer(o.n, "number for -n option") : null;
  const maxLines = limit === "L" ? integer(o.L, "number for -L option") : null;
  if (max !== null && max < 1) throw new Fail("value for -n option should be >= 1");
  const parallel = o.P === undefined ? 1 : integer(o.P, "number for -P option") || 64;
  const chars = o.s === undefined ? 128 * 1024 : integer(o.s, "number for -s option");
  const command = args.length ? args : ["echo"];
  let delim = null;
  if (o[0]) delim = "\0";
  else if (o.d !== undefined) {
    delim = o.d.length > 1 && o.d[0] === "\\" ? ({ n: "\n", t: "\t", 0: "\0", r: "\r", "\\": "\\" })[o.d[1]] : o.d;
    if (delim === undefined || delim.length !== 1) throw new Fail(`Invalid input delimiter \`${o.d}', the delimiter must be either a single character or an escape sequence starting with \\.`);
  }
  let trouble = null;
  /** Each item as it arrives: [text, ends a line]. */
  async function* items() {
    const decoder = new StringDecoder("utf8");
    let word = null, quoted = null, escaped = false;
    const source = (async function* () { for await (const c of chunks(o.a ?? "-")) yield decoder.write(c); yield decoder.end(); })();
    for await (const text of source) {
      if (delim !== null) {
        const parts = ((word ?? "") + text).split(delim);
        word = parts.pop();
        for (const p of parts) yield [p, true];
        continue;
      }
      for (const c of text) {
        if (quoted) {
          if (c === quoted) quoted = null;
          else if (c === "\n") break;
          else word += c;
        } else if (escaped) { word = (word ?? "") + c; escaped = false; }
        else if (c === "\n") { if (word !== null) yield [word, true]; word = null; }
        else if (replace !== undefined && (c === " " || c === "\t")) { if (word !== null) word += c; }
        else if (" \t\r\f\v".includes(c)) { if (word !== null) yield [word, false]; word = null; }
        else if (c === "\\") { escaped = true; word ??= ""; }
        else if (c === '"' || c === "'") { quoted = c; word ??= ""; }
        else word = (word ?? "") + c;
      }
      // A quote has to close on its own line.
      if (quoted && text.indexOf("\n", text.lastIndexOf(quoted) + 1) >= 0) break;
    }
    if (quoted) trouble = `unmatched ${quoted === '"' ? "double" : "single"} quote; by default quotes are special to xargs unless you use the -0 option`;
    else if (word !== null && !(delim !== null && word === "")) yield [word, true];
  }

  /** The command lines to run, each as soon as it is full. */
  async function* lines() {
    let group = [], size = command.join(" ").length, rows = 0, any = false, sent = false;
    const cut = () => { const line = [...command, ...group]; group = []; size = command.join(" ").length; rows = 0; sent = true; return line; };
    for await (const [item, ends] of items()) {
      if (delim === null && o.E !== undefined && item === o.E) break;
      any = true;
      if (replace !== undefined) {
        if (item !== "") yield command.map((c, i) => (i && replace ? c.split(replace).join(item) : c));
        continue;
      }
      const length = Buffer.byteLength(item) + 1;
      if (group.length && size + length > chars) yield cut();
      if (size + length > chars) throw new Fail("argument line too long");
      group.push(item); size += length;
      if (ends) rows++;
      if ((max && group.length >= max) || (maxLines && rows >= maxLines)) yield cut();
    }
    if (group.length) yield cut();
    else if (!any && !sent && replace === undefined && !o.r && !trouble) yield command;
  }

  let code = 0, stop = false;
  const running = new Set();
  const one = (line) => new Promise((done) => {
    if (o.t) err(line.join(" ") + "\n");
    flush();
    const fail = (e) => { note(`${line[0]}: ${reason(e)}`); code = e.code === "ENOENT" ? 127 : 126; stop = true; done(); };
    let child;
    try { child = spawn(line[0], line.slice(1), { stdio: [o.a ? "inherit" : "ignore", "inherit", "inherit"] }); } catch (e) { return fail(e); }
    child.on("error", fail);
    child.on("close", (status, signal) => {
      if (stop && code > 123) return done();
      if (status === 255) { note(`${line[0]}: exited with status 255; aborting`); code = 124; stop = true; }
      // 141 is how ours end when their reader has gone: there is no point in starting more.
      else if (signal || status === 141) { note(`${line[0]}: terminated by signal ${signal ? os.constants.signals[signal] : 13}`); code = 125; stop = true; }
      else if (status) code = 123;
      done();
    });
  });
  for await (const line of lines()) {
    const p = one(line).then(() => running.delete(p));
    running.add(p);
    if (running.size >= parallel) await Promise.race(running);
    if (stop) break;
  }
  await Promise.all(running);
  if (trouble) { note(trouble); return 1; }
  return code;
});
