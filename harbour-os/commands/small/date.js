// Page: harbour-os/commands.md.
import fs from "node:fs";
import { run, out, parse, Fail, quote, reason } from "../lib/cli.js";
import { strftime, parseDate } from "../lib/date.js";
run("date", async (argv) => {
  const { o, args } = parse(argv, { short: "d:uI::Rr:f:s:", long: { "date:": "d", utc: "u", universal: "u", "iso-8601::": "I", "rfc-email": "R", "rfc-2822": "R", "rfc-3339:": "rfc3339", "reference:": "r", "file:": "f", "set:": "s" } });
  if (o.s !== undefined) throw new Fail("the clock is the browser's, and can't be set from here");
  const utc = !!o.u || process.env.TZ === "UTC0";
  let format = null;
  for (const a of args) {
    if (a[0] !== "+") throw new Fail(`invalid date ${quote(a)}`);
    if (format !== null) throw new Fail(`extra operand ${quote(a)}`);
    format = a.slice(1);
  }
  const formats = [format !== null, o.I !== undefined, o.R, o.rfc3339 !== undefined].filter(Boolean).length;
  if (formats > 1) throw new Fail("multiple output formats specified");
  if (o.I !== undefined) {
    const kind = o.I === true ? "date" : o.I;
    const t = { date: "%Y-%m-%d", hours: "%Y-%m-%dT%H%:z", minutes: "%Y-%m-%dT%H:%M%:z", seconds: "%Y-%m-%dT%H:%M:%S%:z", ns: "%Y-%m-%dT%H:%M:%S,%N%:z" }[kind];
    if (!t) throw new Fail(`invalid argument ${quote(kind)} for '--iso-8601'`);
    format = t;
  }
  if (o.R) format = "%a, %d %b %Y %H:%M:%S %z";
  if (o.rfc3339 !== undefined) {
    format = { date: "%Y-%m-%d", seconds: "%Y-%m-%d %H:%M:%S%:z", ns: "%Y-%m-%d %H:%M:%S.%N%:z" }[o.rfc3339];
    if (!format) throw new Fail(`invalid argument ${quote(o.rfc3339)} for '--rfc-3339'`);
  }
  format ??= "%a %b %e %H:%M:%S %Z %Y";
  const show = (d) => out(strftime(format, d, utc) + "\n");
  const read = (text) => {
    const d = parseDate(text, utc);
    if (!d) throw new Fail(`invalid date ${quote(text)}`);
    return d;
  };
  if (o.f !== undefined) {
    for (const line of fs.readFileSync(o.f === "-" ? 0 : o.f, "utf8").replace(/\n$/, "").split("\n")) show(read(line));
  } else if (o.r !== undefined) {
    let st;
    try { st = fs.statSync(o.r); } catch (e) { throw new Fail(`${o.r}: ${reason(e)}`); }
    show(st.mtime);
  } else show(o.d !== undefined ? read(o.d) : new Date());
});
