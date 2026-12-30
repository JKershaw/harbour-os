// The same comparisons as the tests beside this file, with ours run inside the runtime and the real ones on
// this computer. It needs Playwright on the computer, and isn't part of `npm test`.
//
//   node test/inside.cjs small|bash|git [from] [count]
//
// Lines that are meant to differ are left out, as in the tests. `HARBOUR_SHOW=N` shows more than the first 8.
require('./own-path.cjs');
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { pathToFileURL } = require("node:url");
const tool = require("../tools/inside.cjs");

const root = path.join(__dirname, "..");
const [suite = "small", from = "0", count = "80"] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(path.join(root, file)));

/** The cases of a suite, what the real commands give for each, and the files that running ours needs. */
async function prepare() {
  if (suite === "small") {
    const { once } = await load("test/compare.js");
    const known = (await load("test/known.js")).default;
    const cases = [];
    for (const f of fs.readdirSync(path.join(__dirname, "cases")).sort()) cases.push(...(await load(`test/cases/${f}`)).default);
    return {
      cases: cases.map((c) => [].concat(c)).map(([line, real = line]) => ({ line, real })).filter((c) => !known[c.line]),
      real: (c) => once(c.real, false),
      files: { "test/compare.js": "test/compare.js", "build.js": null },
    };
  }
  if (suite === "bash") {
    const bash = await load("bash/test/compare.js");
    const cases = ["shell", "commands", "awkward", "whole"].flatMap((name) => bash.cases(name)).filter((c) => !c.how.differs);
    return {
      cases,
      real: (c) => bash.one(c, c.how.sh ? "/bin/bash" : "/bin/bash", process.env.PATH, true),
      files: { "bash/test/compare.js": "bash/test/compare.js" },
    };
  }
  const git = await load("git/test/compare.js");
  const bash = await load("bash/test/compare.js");
  const check = git.CHECK.replaceAll("/usr/bin/git", "git").replace(/git fsck[^;]*;/, "").replace("git for-each-ref;", "git branch -a; git tag;");
  const cases = git.cases().filter((c) => !c.how.differs).map((c) => ({ ...c, script: `${c.how.bare ? "exec 2>&1\n" : git.SETUP}${c.text}\necho "last $?"`, check }));
  return {
    cases,
    real: async (c) => {
      const base = fs.mkdtempSync(path.join(os.tmpdir(), "hg-"));
      const dir = path.join(base, "w");
      fs.mkdirSync(dir);
      const env = { ...gitEnv(base, dir), PATH: process.env.PATH };
      const r = await bash.run("/bin/bash", ["-c", c.script], { cwd: dir, env, ms: 25000 });
      const k = await bash.run("/bin/bash", ["-c", c.check], { cwd: dir, env, ms: 25000 });
      fs.rmSync(base, { recursive: true, force: true });
      const clean = (s) => Buffer.from(s, "latin1").toString().replaceAll(base, "/BASE");
      return { out: clean(r.out + r.err), left: clean(k.out + k.err) };
    },
    files: { "bash/test/compare.js": "bash/test/compare.js" },
  };
}

const gitEnv = (base, dir) => ({ HOME: base, TOP: dir, LC_ALL: "C.UTF-8", TZ: "UTC", TERM: "dumb", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: base, GIT_AUTHOR_DATE: "1700000000 +0100", GIT_COMMITTER_DATE: "1700000000 +0100", GITHUB_TOKEN: "" });

/** Stands in for the build inside the runtime: the tests there get a copy of what was mounted. */
const INSTALLED = `import fs from 'node:fs';
export async function build(out) {
  fs.cpSync('/home/me/.harbour-os', out, { recursive: true });
  for (const name of fs.readdirSync(out + '/bin')) fs.chmodSync(out + '/bin/' + name, 0o755);
}
`;

/** Runs inside the runtime: ours for every case, a few at a time. */
const INSIDE = `
import fs from 'node:fs';
const { suite, cases } = JSON.parse(fs.readFileSync('t/cases.json', 'utf8'));
const OUT = '/home/me/.harbour-os';
const gitEnv = ${gitEnv.toString()};
let ours;
if (suite === 'small') {
  const { once } = await import('/home/me/t/test/compare.js');
  ours = (c) => once(c.line, true, OUT + '/bin/bash');
} else {
  const bash = await import('/home/me/t/bash/test/compare.js');
  if (suite === 'bash') ours = (c) => bash.one(c, OUT + '/bin/' + (c.how.sh ? 'sh' : 'bash'), OUT + '/bin:/usr/local/bin', false);
  else ours = async (c) => {
    const base = fs.mkdtempSync('/tmp/hg-'), dir = base + '/w';
    fs.mkdirSync(dir);
    const env = { ...gitEnv(base, dir), PATH: OUT + '/bin:/usr/local/bin:/usr/bin:/bin', NODE_OPTIONS: process.env.NODE_OPTIONS };
    const r = await bash.run(OUT + '/bin/bash', ['-c', c.script], { cwd: dir, env, ms: 40000 });
    const k = await bash.run(OUT + '/bin/bash', ['-c', c.check], { cwd: dir, env, ms: 40000 });
    fs.rmSync(base, { recursive: true, force: true });
    const clean = (s) => Buffer.from(s, 'latin1').toString().replaceAll(base, '/BASE');
    return { out: clean(r.out + r.err), left: clean(k.out + k.err) };
  };
}
let next = 0, done = 0;
const results = new Array(cases.length);
const save = () => fs.writeFileSync('t/results.json', JSON.stringify(results));
await Promise.all([1, 2, 3, 4].map(async () => {
  while (next < cases.length) {
    const i = next++;
    try { results[i] = await ours(cases[i]); } catch (error) { results[i] = { threw: String(error.stack ?? error) }; }
    save(); if (++done % 10 === 0) console.log(done);
  }
}));
save();
process.exit(0);
`;

/** What differs only because of where it runs: the runtime makes files group-writable, and the user is `me`. */
const asHere = (value) => (typeof value === "string"
  ? value.replace(/\b664\b/g, "644").replace(/\b775\b/g, "755").replace(/rw-rw-r--/g, "rw-r--r--").replace(/rwxrwxr-x/g, "rwxr-xr-x").replace(/\bme( +)me\b/g, "root$1root").replace(/\bblitz([ /]+)blitz\b/g, "root$1root")
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asHere(v)])) : value);

function differences(c, expected, found) {
  let real = expected;
  const ours = asHere(found);
  if (!ours) return "  did not finish";
  if (ours.threw) return `  ${ours.threw.slice(0, 300)}`;
  const show = (v) => JSON.stringify(v)?.slice(0, 260);
  const why = [];
  const look = (name, a, b) => { if (a !== b) why.push(`  ${name}\n    real ${show(a)}\n    ours ${show(b)}`); };
  // Only the names that differ, when two lists of files do.
  if (suite === "small" && real.files !== ours.files) {
    const [a, b] = [real.files.split("\n"), ours.files.split("\n")];
    real = { ...real, files: a.filter((x) => !b.includes(x)).join("; ") };
    ours.files = b.filter((x) => !a.includes(x)).join("; ");
  }
  if (suite === "git") {
    // In the runtime a program's two outputs come by two pipes, so with `2>&1` their lines can change places.
    const lines = (text = "") => text.split("\n").sort().join("\n");
    look("output", lines(real.out), lines(ours.out));
    look("left", real.left, ours.left);
  } else if (suite === "bash") {
    look("exit", real.code, ours.code);
    look("stdout", real.out, ours.out);
    if (!c.how.errors) look("stderr", real.err, ours.err);
    for (const f of new Set([...Object.keys(real.files), ...Object.keys(ours.files)])) look(`file ${f}`, real.files[f], ours.files[f]);
  } else {
    look("stdout", real.stdout, ours.stdout);
    look("exit", real.code, ours.code);
    look("files", real.files, ours.files);
    look("says something", Boolean(real.stderr), Boolean(ours.stderr));
    if (why.length && ours.stderr) why.push(`  ours said ${show(ours.stderr)}`);
  }
  return why.join("\n");
}

(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-inside-"));
  await (await load("build.js")).build(out);
  const { cases, real, files } = await prepare();
  // Lines that remove the folder they are run in are left to the tests on this computer.
  // Some lines lean on what the runtime hasn't: `zip` and programs in /usr/bin to make something with, and folders of
  // the same size as here.
  const numbered = process.env.HARBOUR_ONLY ? process.env.HARBOUR_ONLY.split(",").map((n) => cases[Number(n)]) : cases.slice(Number(from), Number(from) + Number(count));
  const chosen = numbered.filter((c) => !/(^|[;&|] *)zip |\/usr\/bin\/|%y %m %s/.test(c.line ?? "")).filter((c) => !/\brm\s+-\w*r\w*\s+\.{1,2}(\s|;|$)/.test(c.line ?? c.text));
  const expected = [];
  for (let i = 0; i < chosen.length; i += 8) expected.push(...await Promise.all(chosen.slice(i, i + 8).map(real)));

  const text = (contents) => ({ file: { b64: Buffer.from(contents).toString("base64") } });
  const tree = { ".harbour-os": { directory: tool.pack(out) }, t: { directory: { "cases.json": text(JSON.stringify({ suite, cases: chosen })), "inside.mjs": text(INSIDE), "package.json": text('{ "type": "module" }') } } };
  for (const [name, source] of Object.entries(files)) {
    let folder = tree.t.directory;
    const parts = name.split("/");
    for (const part of parts.slice(0, -1)) folder = (folder[part] ??= { directory: {} }).directory;
    folder[parts.at(-1)] = text(source ? fs.readFileSync(path.join(root, source)) : INSTALLED);
  }
  const container = await tool.open();
  const { page } = container;
  try {
    // One file at a time, and not `mount` with a tree: that changes bytes beyond ASCII (seen with 1.6.1).
    await page.evaluate(() => window.start({}));
    const put = async (at, directory) => {
      for (const [name, node] of Object.entries(directory)) {
        const where = at ? `${at}/${name}` : name;
        if (node.directory) {
          await page.evaluate((p) => wc.fs.mkdir(p, { recursive: true }), where);
          await put(where, node.directory);
        } else await page.evaluate(([p, b64]) => wc.fs.writeFile(p, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))), [where, node.file.b64]);
      }
    };
    await put("", tree);
    const env = tool.ENV;
    await page.evaluate((names) => window.run("node", ["-e", "const f=require('fs');for(const n of process.argv.slice(1))f.chmodSync(n,0o755)", ...names], {}), fs.readdirSync(path.join(out, "bin")).map((n) => `.harbour-os/bin/${n}`));
    const ran = await page.evaluate((env) => window.run("node", ["t/inside.mjs"], env, 150000), env);
    if (ran.code) throw new Error(ran.out);
    const results = JSON.parse(await page.evaluate(() => wc.fs.readFile("t/results.json", "utf-8")));
    if (ran.code || !results.every(Boolean) || results.length < chosen.length) console.log(`inside.mjs ended with ${ran.code}: ${ran.out.slice(-1500)}`);
    let bad = 0;
    chosen.forEach((c, i) => {
      const why = differences(c, expected[i], results[i]);
      if (!why) return;
      if (process.env.HARBOUR_LIST) { bad++; console.log(`[${Number(from) + i}] ${(c.line ?? c.text).slice(0, 110).replace(/\n/g, " ⏎ ")} :: ${[...why.matchAll(/^  ([\w ]+?)(?: \S+)?$/gm)].map((m) => m[1]).join(",")}`); return; }
      if (++bad <= Number(process.env.HARBOUR_SHOW || 8)) console.log(`## [${Number(from) + i}] ${c.line ?? c.text.slice(0, 200)}\n${why}`);
    });
    console.log(`${suite}: ${chosen.length} of ${cases.length} comparisons from ${from}, ${bad} differ`);
    process.exitCode = bad ? 1 : 0;
  } finally {
    await container.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exit(2); });
