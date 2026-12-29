// Page: harbour-os/commands.md.
import { run, out, parse, eachFile, chunks, lineBatches } from "../lib/cli.js";
run("cat", async (argv) => {
  const { o, args } = parse(argv, { short: "nbAeEtTsvu", long: { number: "n", "number-nonblank": "b", "show-all": "A", "show-ends": "E", "show-tabs": "T", "squeeze-blank": "s", "show-nonprinting": "v" } });
  const ends = o.E || o.A || o.e, tabs = o.T || o.A || o.t, show = o.v || o.A || o.e || o.t;
  const plain = !(o.n || o.b || ends || tabs || show || o.s);
  let number = 0, blanks = 0, start = true;
  await eachFile(args, async (f) => {
    if (plain) { for await (const c of chunks(f)) await out(c); return; }
    for await (const batch of lineBatches(f)) {
      for (const line of batch) {
        const nl = line.at(-1) === 10;
        const body = nl ? line.subarray(0, -1) : line;
        const empty = start && nl && !body.length;
        blanks = empty ? blanks + 1 : 0;
        if (o.s && blanks > 1) continue;
        if (start && (o.b ? !empty : o.n)) out(String(++number).padStart(6) + "\t");
        let s = body.toString("latin1");
        if (show) s = s.replace(/[^\t\x20-\x7e]/g, (ch) => {
          let c = ch.charCodeAt(0), pre = "";
          if (c >= 128) { pre = "M-"; c -= 128; }
          return pre + (c < 32 ? "^" + String.fromCharCode(c + 64) : c === 127 ? "^?" : String.fromCharCode(c));
        });
        if (tabs) s = s.replaceAll("\t", "^I");
        out(s, "latin1");
        if (nl) await out(ends ? "$\n" : "\n");
        start = nl;
      }
    }
  });
});
