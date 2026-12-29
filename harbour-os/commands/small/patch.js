// Page: harbour-os/commands.md. GNU patch, for unified diffs.
import fs from "node:fs";
import path from "node:path";
import { run, out, parse, readAll, reason, Fail, quote } from "../lib/cli.js";
import { parsePatch, reversed, applyHunks, splitLines, hunkText, Corrupt } from "../lib/patch.js";

const lines = (n) => `${n} line${Math.abs(n) === 1 ? "" : "s"}`;
const hunks = (n) => `${n} hunk${n === 1 ? "" : "s"}`;
run("patch", async (argv) => {
  const { o, args } = parse(argv, {
    short: "p:Ri:d:o:r:F:bNsfuEt", code: 2,
    long: { "strip:": "p", reverse: "R", "input:": "i", "directory:": "d", "output:": "o", "reject-file:": "r", "fuzz:": "F", backup: "b", forward: "N", silent: "s", quiet: "s", force: "f", unified: "u", "remove-empty-files": "E", batch: "t", "dry-run": "dry", "no-backup-if-mismatch": "nomis" },
  });
  if (args.length > 2) throw new Fail(`extra operand ${quote(args[2])}`, 2);
  if (o.d !== undefined) try { process.chdir(o.d); } catch (e) { throw new Fail(`**** Can't change to directory ${o.d} : ${reason(e)}`, 2); }
  const [operand, patchFile = o.i] = args;
  let bytes;
  try { bytes = await readAll(patchFile ?? "-"); } catch (e) { throw new Fail(`**** Can't open patch file ${patchFile} : ${reason(e)}`, 2); }
  let files;
  try { files = parsePatch(bytes); } catch (e) { if (e instanceof Corrupt) throw new Fail(`**** malformed patch at line ${e.line}`, 2); throw e; }
  if (!files.length) {
    if (!bytes.toString().trim()) return 0;
    throw new Fail("**** Only garbage was found in the patch input.", 2);
  }
  const fuzz = o.F === undefined ? 2 : Number(o.F);
  const say = (t) => (o.s ? undefined : out(t + "\n"));
  // Without -p only the last part of a name counts.
  const strip = (name) => {
    if (name === null) return null;
    if (o.p === undefined) return path.basename(name);
    const parts = name.split(/\/+/);
    return parts.length > Number(o.p) ? parts.slice(Number(o.p)).join("/") : null;
  };
  let failed = 0, made = "";
  // A `.rej` file starts as the patch did, with names as `-p` leaves them.
  const rejected = (f, target, list) => `--- ${f.old === null ? "/dev/null" : strip(f.old) ?? target}${f.stamps?.[0] ?? ""}\n+++ ${f.new === null ? "/dev/null" : strip(f.new) ?? target}${f.stamps?.[1] ?? ""}\n` + list.map(hunkText).join("");
  for (let f of files) {
    if (o.R) f = reversed(f);
    if (f.binary) { out(`File ${strip(f.new ?? f.old)}: git binary diffs are not supported.\n`); failed = 1; continue; }
    const names = [strip(f.rename || f.copy ? "a/" + f.from : f.old), strip(f.rename || f.copy ? "b/" + f.to : f.new)];
    const exists = (n) => n !== null && fs.existsSync(n);
    const name = operand ?? (exists(names[0]) ? names[0] : exists(names[1]) ? names[1] : f.created ? names[1] : null);
    if (name === null) {
      out(`can't find file to patch at input line ${1}\nPerhaps you ${o.p === undefined ? "should have used the -p or --strip option?" : "used the wrong -p or --strip option?"}\nSkipping patch.\n${hunks(f.hunks.length)} out of ${hunks(f.hunks.length)} ignored\n`);
      failed = 1; continue;
    }
    // Nothing outside the folder is written to on a patch's word.
    const target = operand ?? (f.rename || f.copy ? names[1] : name);
    if (!operand && [name, target].some((n) => path.isAbsolute(n) || n.split("/").includes(".."))) { out(`Ignoring potentially dangerous file name ${name}\n`); failed = 1; continue; }
    let source = [], mode;
    if (exists(name)) {
      const s = fs.statSync(name);
      if (!s.isFile()) { out(`File ${name} is not a regular file -- refusing to patch\n`); failed = 1; continue; }
      mode = s.mode & 0o7777; source = splitLines(fs.readFileSync(name).toString("latin1"));
    }
    say(`${o.dry ? "checking" : "patching"} file ${o.o ?? target}${f.rename ? ` (renamed from ${name})` : f.copy ? ` (copied from ${name})` : o.o !== undefined ? ` (read from ${name})` : ""}`);
    let result = applyHunks(source, f.hunks, { fuzz });
    if (result.done.some((d) => !d.ok || d.fuzz) && (f.created ? source.length : true) && f.hunks.length) {
      const back = applyHunks(source, reversed(f).hunks, { fuzz: 0 });
      if (back.done[0].ok && !(result.done[0].ok && !result.done[0].fuzz && !f.created)) {
        const seen = o.R ? "Unreversed patch detected!" : "Reversed (or previously applied) patch detected!";
        if (o.N) out(`${seen}  Skipping patch.\n`);
        else if (o.f) { /* forced: as it stands */ }
        else if (o.t) { out(`${seen}  ${o.R ? "Ignoring" : "Assuming"} -R.\n`); f = reversed(f); result = applyHunks(source, f.hunks, { fuzz }); }
        else out(`${seen}  ${o.R ? "Ignore" : "Assume"} -R? [n] \nApply anyway? [n] \nSkipping patch.\n`);
        if (o.N || (!o.f && !o.t)) {
          const n = f.hunks.length, rej = o.r ?? `${target}.rej`;
          out(`${n} out of ${hunks(n)} ignored${o.dry ? "" : ` -- saving rejects to file ${rej}`}\n`);
          if (!o.dry) fs.writeFileSync(rej, rejected(f, target, f.hunks), "latin1");
          failed = 1; continue;
        }
      }
    }
    const bad = [];
    for (const d of result.done) {
      if (!d.ok) { const h = f.hunks[d.hunk - 1], by = d.at - h.newStart + result.done.slice(0, d.hunk - 1).reduce((a, x) => a + (x.ok ? f.hunks[x.hunk - 1].newCount - f.hunks[x.hunk - 1].oldCount : 0), 0); bad.push({ ...h, oldStart: h.oldStart + by, newStart: h.newStart + by }); say(`Hunk #${d.hunk} FAILED at ${d.at}.`); }
      else if (d.fuzz || d.offset) say(`Hunk #${d.hunk} succeeded at ${d.at}${d.fuzz ? ` with fuzz ${d.fuzz}` : ""}${d.offset ? ` (offset ${lines(d.offset)})` : ""}.`);
    }
    if (bad.length) {
      const rej = o.r ?? `${target}.rej`;
      out(`${bad.length} out of ${hunks(f.hunks.length)} FAILED${o.dry ? "" : ` -- saving rejects to file ${rej}`}\n`);
      if (!o.dry && rej !== "-") fs.writeFileSync(rej, rejected(f, target, bad), "latin1");
      failed = 1;
    }
    const text = result.lines.join("");
    const gone = !bad.length && (f.deleted || (o.E && !text));
    if (f.deleted && text) { say(`Not deleting file ${target} as content differs from patch`); failed = 1; }
    if (o.dry) continue;
    if (o.o !== undefined) { made += text; if (o.o === "-") await out(text, "latin1"); else fs.writeFileSync(o.o, made, "latin1"); continue; }
    // A copy of what was there, when asked, or when a hunk didn't fit as it stood.
    const unsure = result.done.some((d) => !d.ok || d.fuzz || d.offset);
    if (exists(name) && (o.b || (unsure && !o.nomis && !process.env.POSIXLY_CORRECT))) fs.copyFileSync(name, `${name}.orig`);
    else if (o.b && !exists(name)) fs.writeFileSync(`${name}.orig`, "");
    if (gone && !text) {
      fs.rmSync(target, { force: true });
      for (let d = path.dirname(target); d !== "." && d !== "/"; d = path.dirname(d)) try { fs.rmdirSync(d); } catch { break; }
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, "latin1");
    const want = f.newMode !== undefined ? f.newMode & 0o7777 : mode;
    if (want !== undefined && (f.newMode !== undefined && f.newMode !== f.oldMode || f.rename || f.copy)) fs.chmodSync(target, want);
    if (f.rename && name !== target) fs.rmSync(name, { force: true });
  }
  return failed;
}, { failure: 2 });
