// Runs one line with the real commands and with ours, on the same files, and compares.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "../build.js";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-out-"));
await build(OUT);
process.on("exit", () => fs.rmSync(OUT, { recursive: true, force: true }));

const BIN = path.join(OUT, "bin");
// Where the real ones are looked for. node is kept on it for ours.
const REAL = [path.dirname(process.execPath), "/usr/local/bin", "/usr/bin", "/bin"].join(":");
const DATE = new Date("2025-03-04T05:06:07Z");

export function fixtures(dir) {
  const put = (name, data, mode) => {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data);
    if (mode) fs.chmodSync(p, mode);
  };
  put("a.txt", "alpha\nbeta\ngamma\ndelta\nepsilon\nzeta\neta\ntheta\niota\nkappa\nlambda\nmu\n");
  put("b.txt", "alpha\nbeta\nGAMMA\ndelta\nzeta\neta\ntheta\nnew line\niota\nkappa\nlambda\nmu\n");
  put("nums.txt", "10\n9\n2\n33\n2\n-4\n0.5\n100\n");
  put("people.csv", "name,age,city\nann,31,Oslo\nbob,25,Paris\ncat,47,Oslo\ndan,25,Rome\n");
  put("table.txt", "apple  3 red\nbanana 12 yellow\ncherry 7  red\n\tdate\t1\tbrown\n");
  put("words.txt", "the cat sat on the mat\nThe Cat\nconcatenate\ncat.\ndog-cat\n\nfoo123bar\n");
  put("dups.txt", "a\na\nb\nc\nc\nc\nA\na\n");
  put("noeol.txt", "one\ntwo");
  put("utf8.txt", "héllo wörld\nnaïve café\n日本語テキスト\n");
  put("empty", "");
  put("bin.dat", Buffer.from([0, 1, 2, 3, 255, 254, 10, 65, 66, 0, 10]));
  put("with space.txt", "spaced out\n");
  put("src/main.js", "import x from './lib/util.js';\n// TODO: fix\nconsole.log(x);\n");
  put("src/lib/util.js", "export default 42; // todo later\n");
  put("src/lib/data.json", '{"a": 1}\n');
  put("src/README.md", "# Title\n\nSome text.\n");
  put("src/.hidden", "secret TODO\n");
  put("run.sh", "#!/bin/sh\necho hi\n", 0o755);
  fs.mkdirSync(path.join(dir, "emptydir"));
  fs.symlinkSync("a.txt", path.join(dir, "link"));
  const age = (p) => {
    for (const n of fs.readdirSync(p)) {
      const q = path.join(p, n), st = fs.lstatSync(q);
      if (st.isDirectory()) age(q);
      st.isSymbolicLink() ? fs.lutimesSync(q, DATE, DATE) : fs.utimesSync(q, DATE, DATE);
    }
    fs.utimesSync(p, DATE, DATE);
  };
  age(dir);
}

export function snapshot(dir, at = "") {
  let all = "";
  if (!fs.existsSync(path.join(dir, at))) return "(the folder is gone)\n";
  for (const n of fs.readdirSync(path.join(dir, at)).sort()) {
    const rel = at ? `${at}/${n}` : n;
    const st = fs.lstatSync(path.join(dir, rel));
    if (st.isSymbolicLink()) all += `${rel} -> ${fs.readlinkSync(path.join(dir, rel))}\n`;
    else if (st.isDirectory()) all += `${rel}/ ${(st.mode & 0o7777).toString(8)}\n` + snapshot(dir, rel);
    // Archives hold times and are compressed differently; the cases unpack them instead.
    else if (/\.(tar|tgz|gz|zip)$/.test(n)) all += `${rel} ${(st.mode & 0o7777).toString(8)}\n`;
    else all += `${rel} ${(st.mode & 0o7777).toString(8)} ${crypto.createHash("md5").update(fs.readFileSync(path.join(dir, rel))).digest("hex")}\n`;
  }
  return all;
}

export function once(line, ours, shell = "/bin/bash") {
  // The same folder name for both, so that full paths compare.
  const holder = fs.mkdtempSync(path.join(os.tmpdir(), "harbour-case-"));
  const dir = path.join(holder, "w");
  fs.mkdirSync(dir);
  fixtures(dir);
  const env = { PATH: ours ? `${BIN}:${REAL}` : REAL, HOME: holder, LANG: "C.UTF-8", LC_ALL: "C.UTF-8", TZ: "UTC", USER: os.userInfo().username, TMPDIR: holder, ...(process.env.NODE_OPTIONS && { NODE_OPTIONS: process.env.NODE_OPTIONS }) };
  return new Promise((done) => {
    // bash has some of these built in, and it is the programs that are being compared.
    const child = spawn(shell, ["-c", `enable -n echo printf test [ true false pwd\n${line}`], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const stdout = [], stderr = [];
    child.stdout.on("data", (d) => stdout.push(d));
    child.stderr.on("data", (d) => stderr.push(d));
    // WebContainers has no groups of processes.
    const timer = setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } }, 8000);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const tidy = (b) => Buffer.concat(b).toString("latin1").replaceAll(holder, "HOLDER");
      const result = { stdout: tidy(stdout), code: code ?? signal, files: snapshot(dir), stderr: tidy(stderr) };
      fs.rmSync(holder, { recursive: true, force: true });
      done(result);
    });
  });
}

/** `real` is the line for the original, when it has to be written differently. */
export async function compare(line, real = line) {
  const [a, b] = await Promise.all([once(real, false), once(line, true)]);
  const differs = [];
  if (a.stdout !== b.stdout) differs.push("stdout");
  if (a.code !== b.code) differs.push("exit");
  if (a.files !== b.files) differs.push("files");
  // Messages are worded our own way here and there, but there has to be one.
  if (a.stderr && !b.stderr) differs.push("silent");
  if (!a.stderr && b.stderr) differs.push("noisy");
  return { line, differs, real: a, ours: b };
}
