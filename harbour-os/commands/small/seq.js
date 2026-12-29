// Page: harbour-os/commands.md.
import { run, out, Fail, quote, outForEver } from "../lib/cli.js";
import { convert, unescape } from "../lib/format.js";
run("seq", async (argv) => {
  let sep = "\n", equal = false, format = null, i = 0;
  for (; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { i++; break; }
    if (a === "-w" || a === "--equal-width") equal = true;
    else if (a.startsWith("--separator=")) sep = a.slice(12);
    else if (a.startsWith("--format=")) format = a.slice(9);
    else if (a.startsWith("-s")) sep = a.slice(2) || argv[++i];
    else if (a.startsWith("-f")) format = a.slice(2) || argv[++i];
    else if (/^-[^\d.i]/.test(a)) throw new Fail(`invalid or unsupported option '${a}'`);
    else break;
  }
  const rest = argv.slice(i);
  if (!rest.length) throw new Fail("missing operand");
  if (rest.length > 3) throw new Fail(`extra operand ${quote(rest[3])}`);
  const nums = rest.map((a) => {
    const n = /^\s*[+-]?inf/i.test(a) ? (a.trim()[0] === "-" ? -Infinity : Infinity) : Number(a);
    if (a.trim() === "" || Number.isNaN(n)) throw new Fail(`invalid floating point argument: ${quote(a)}`);
    return n;
  });
  const [first, step, last] = nums.length === 1 ? [1, 1, nums[0]] : nums.length === 2 ? [nums[0], 1, nums[1]] : nums;
  if (step === 0) throw new Fail(`invalid Zero increment value: ${quote(rest[1])}`);
  const decimals = (s) => { const m = /^[^.eE]*(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s ?? "1"); return m ? Math.max(0, (m[1]?.length ?? 0) - Number(m[2] ?? 0)) : 6; };
  const places = Math.max(decimals(rest.length > 1 ? rest[0] : "1"), decimals(rest.length > 2 ? rest[1] : "1"));
  let width = 0;
  if (equal) width = Math.max(first.toFixed(places).length, (Number.isFinite(last) ? last : first).toFixed(places).length);
  let spec = null;
  if (format !== null) {
    spec = /^((?:[^%]|%%)*)%([-+ #0']*)(\d*)(?:\.(\d*))?L?([aefgEFG])((?:[^%]|%%)*)$/.exec(format);
    if (!spec) throw new Fail(`format ${quote(format)} has no % directive or too many`);
  }
  const show = (n) => {
    if (spec) return spec[1].replaceAll("%%", "%") + convert(spec[2], Number(spec[3]), spec[4] === undefined ? undefined : Number(spec[4]), spec[5], n) + spec[6].replaceAll("%%", "%");
    const s = n.toFixed(places);
    if (s.length >= width) return s;
    return s[0] === "-" ? "-" + s.slice(1).padStart(width - 1, "0") : s.padStart(width, "0");
  };
  let buffer = "", any = false;
  const scale = 10 ** places;
  for (let k = 0; ; k++) {
    const n = places ? Math.round((first + k * step) * scale) / scale : first + k * step;
    if (step > 0 ? n > last : n < last) break;
    buffer += (any ? sep : "") + show(n); any = true;
    if (buffer.length > 16384) { await (Number.isFinite(last) ? out(buffer) : outForEver(buffer)); buffer = ""; }
  }
  if (any) out(buffer + "\n");
  return 0;
});
