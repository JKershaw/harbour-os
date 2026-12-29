// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, lineBatches, text, Fail, integer, quote } from "../lib/cli.js";
import { compile } from "../lib/regex.js";
run("nl", async (argv) => {
  const { o, args } = parse(argv, { short: "b:n:w:s:v:i:", long: { "body-numbering:": "b", "number-format:": "n", "number-width:": "w", "number-separator:": "s", "starting-line-number:": "v", "line-increment:": "i" } });
  const style = o.b ?? "t", format = o.n ?? "rn", width = integer(o.w ?? "6", "line number field width"), sep = o.s ?? "\t";
  if (!/^([atn]|p.*)$/.test(style)) throw new Fail(`invalid body numbering style: ${quote(style)}`);
  if (!["ln", "rn", "rz"].includes(format)) throw new Fail(`invalid line numbering format: ${quote(format)}`);
  const re = style[0] === "p" ? compile(style.slice(1)) : null;
  let n = integer(o.v ?? "1", "starting line number"), part = "body";
  const step = integer(o.i ?? "1", "line increment");
  await eachFile(args, async (f) => {
    for await (const batch of lineBatches(f)) for (const line of batch) {
      const [s, enc] = text(line);
      const mark = { "\\:\\:\\:": "header", "\\:\\:": "body", "\\:": "footer" }[s];
      if (mark) { if (mark === "header") n = integer(o.v ?? "1", "starting line number"); part = mark; await out("\n"); continue; }
      const yes = part === "body" && (style === "a" || (style === "t" && s !== "") || re?.test(s));
      if (yes) {
        const num = format === "ln" ? String(n).padEnd(width) : format === "rz" ? (n < 0 ? "-" + String(-n).padStart(width - 1, "0") : String(n).padStart(width, "0")) : String(n).padStart(width);
        n += step;
        out(num + sep);
      } else out(" ".repeat(width + sep.length));
      await out(s + "\n", enc);
    }
  });
});
