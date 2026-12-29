// Page: harbour-os/commands.md.
import { run, out, parse, chunks, integer, Fail, reason } from "../lib/cli.js";
run("base64", async (argv) => {
  const { o, args } = parse(argv, { short: "diw:D", long: { decode: "d", "ignore-garbage": "i", "wrap:": "w" } });
  if (args.length > 1) throw new Fail(`extra operand '${args[1]}'`);
  const file = args[0] ?? "-";
  try {
    if (o.d || o.D) {
      let held = "";
      const groups = /^(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)*/;
      const bytes = (s) => Buffer.concat((s.match(/[A-Za-z0-9+/]+=*/g) ?? []).map((part) => Buffer.from(part, "base64")));
      for await (const c of chunks(file)) {
        let s = c.toString("latin1").replace(/\n/g, "");
        if (o.i) s = s.replace(/[^A-Za-z0-9+/=]/g, "");
        held += s;
        const whole = held.slice(0, held.length - (held.length % 4));
        const good = groups.exec(whole)[0].length;
        await out(bytes(whole.slice(0, good)));
        // What can be decoded is printed before complaining.
        if (good !== whole.length) { out(bytes(/^[A-Za-z0-9+/]*/.exec(whole.slice(good))[0])); throw new Fail("invalid input"); }
        held = held.slice(whole.length);
      }
      if (held) { out(bytes(/^[A-Za-z0-9+/]*/.exec(held)[0])); throw new Fail("invalid input"); }
      return 0;
    }
    const wrap = integer(o.w ?? "76", "wrap size");
    let rest = Buffer.alloc(0), line = "";
    const put = async (s) => {
      if (!wrap) return out(s);
      line += s;
      let i = 0;
      for (; i + wrap <= line.length; i += wrap) await out(line.slice(i, i + wrap) + "\n");
      line = line.slice(i);
    };
    for await (const c of chunks(file)) {
      const all = rest.length ? Buffer.concat([rest, c]) : c;
      const n = all.length - (all.length % 3);
      await put(all.toString("base64", 0, n));
      rest = Buffer.from(all.subarray(n));
    }
    await put(rest.toString("base64"));
    if (line) out(line + "\n");
  } catch (e) {
    if (e.fail || !e.code) throw e;
    throw new Fail(`${file}: ${reason(e)}`);
  }
});
