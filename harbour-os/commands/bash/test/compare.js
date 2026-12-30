// Runs the same thing with the real bash and with ours, on the same files, and compares what comes out.
// A case is a block of text in cases/*.txt; blocks are divided by lines that say "---". A block may begin with:
//   #: script            run it as a file, with the arguments a "b c", and not with -c
//   #: stdin             give it to bash as its standard input
//   #: sh                call it as sh
//   #: differs REASON    we know that it differs, and why. It fails if it doesn't, so that the list stays true
//   #: errors REASON     only the words of the error messages differ
import '../../test/own-path.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));

/** A folder with only node and the real git, so that every other command has to be ours. */
export function tools(OUT) {
  const d = path.join(root, 'tools'); fs.mkdirSync(d, { recursive: true });
  const real = (n) => (process.env.PATH.split(':').map((p) => path.join(p, n)).find((f) => fs.existsSync(f)));
  for (const n of ['node', 'npm', 'npx', 'git']) { const f = path.join(d, n); if (!fs.existsSync(f) && real(n)) fs.symlinkSync(fs.realpathSync(real(n)), f); }
  return `${path.join(OUT, 'bin')}:${d}`;
}
export function files(dir) {
  fs.mkdirSync(path.join(dir, 'src/deep'), { recursive: true }); fs.mkdirSync(path.join(dir, 'a dir'));
  const w = (f, s, m) => { fs.writeFileSync(path.join(dir, f), s); fs.utimesSync(path.join(dir, f), 1.7e9, 1.7e9); if (m) fs.chmodSync(path.join(dir, f), m); };
  w('fruit.txt', 'apple\nbanana\ncherry\napple\nDate\nelderberry\n'); w('nums.txt', '10\n9\n2\n33\n1\n'); w('data.csv', 'name,age,city\nann,31,Oslo\nbob,25,Rome\ncy,40,Oslo\n');
  w('a dir/with space.txt', 'one two\n'); w('src/app.js', "import x from './x.js';\n// TODO: fix\nfunction main() {\n  console.log('hi');\n}\nmain();\n"); w('src/x.js', 'export default 1;\n'); w('src/deep/util.ts', 'export const u = 2; // TODO later\n');
  w('package.json', '{\n  "name": "demo",\n  "version": "1.2.3",\n  "scripts": { "hello": "echo hello from npm", "fail": "exit 3" },\n  "dependencies": { "b": "2", "a": "1" }\n}\n');
  w('.hidden', 'h\n'); w('empty', ''); w('noeol', 'no newline'); w('uni.txt', 'café\nnaïve ✓\n日本語\n'); w('tabs.txt', 'a\tb\tc\n1\t2\t3\n');
  w('run.sh', '#!/bin/bash\necho "run: $0 $# $1"\nexit ${2:-0}\n', 0o755); w('tool', '#!/usr/bin/env node\nconsole.log(process.argv.slice(2).join("|"));process.exit(4);\n', 0o755); w('plain.sh', 'echo plain $1\n', 0o644);
  w('in.mjs', "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('got '+JSON.stringify(s)))\n");
}
export function tree(dir) {
  const out = {}; const go = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); const n = r + e.name; if (n.endsWith('.git/index') || n.includes('.git/objects') || n.includes('.git/hooks/') || n.includes('.git/logs')) continue; if (e.isDirectory()) { out[`${n}/`] = ''; go(p, `${n}/`); } else out[n] = e.isSymbolicLink() ? `-> ${fs.readlinkSync(p)}` : `${(fs.statSync(p).mode & 0o777).toString(8)} ${fs.readFileSync(p, 'latin1')}`; } };
  go(dir, ''); return out;
}
export function run(cmd, args, { cwd, env, input = '', ms = 15000, argv0 = path.basename(cmd) }) {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env, detached: true, argv0 }); const out = []; const err = [];
    p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => err.push(d)); p.stdin.on('error', () => {}); p.stdin.end(input);
    const t = setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* it ended */ } }, ms);
    p.on('close', (code, signal) => { clearTimeout(t); done({ code: code ?? signal, out: Buffer.concat(out).toString('latin1'), err: Buffer.concat(err).toString('utf8') }); });
  });
}
let count = 0;
export async function one(c, bash, PATH, real) {
  const base = path.join(root, `${real ? 'r' : 'o'}${String(++count).padStart(5, '0')}`); const cwd = path.join(base, 'w'); files(cwd);
  const env = { HOME: cwd, PATH, LC_ALL: 'C.UTF-8', TZ: 'UTC', TERM: 'dumb', USER: 'me', NO_UPDATE_NOTIFIER: '1', npm_config_update_notifier: 'false', npm_config_cache: path.join(root, 'npm'), GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_DATE: '1700000000 +0000', GIT_COMMITTER_DATE: '1700000000 +0000', GIT_CEILING_DIRECTORIES: root };
  let args; let input = 'typed line\nsecond line\n';
  if (c.how.script) { fs.writeFileSync(path.join(cwd, 't.sh'), c.text); args = ['t.sh', 'a', 'b c']; } else if (c.how.stdin) { args = ['-s', 'a']; input = c.text; } else args = ['-c', c.text];
  const r = await run(bash, args, { cwd, env, input, argv0: c.how.sh ? 'sh' : 'bash', ms: c.how.slow ? 30000 : 15000 });
  const clean = (s) => s.replaceAll(base, '/BASE').replace(/^\/\S*\/(bash|sh): /gm, '$1: ').replace(/(line \d+: +)\d+ (Terminated|Killed)/g, '$1PID $2');
  const res = { code: r.code, out: clean(r.out), err: clean(r.err), files: tree(cwd) };
  fs.rmSync(base, { recursive: true, force: true });
  return res;
}
export function cases(name) {
  return fs.readFileSync(path.join(here, 'cases', `${name}.txt`), 'utf8').split(/^---\n/m).filter((t) => t.trim()).map((t) => {
    const how = {}; let text = t; for (let m; (m = /^#: (\w+) ?(.*)\n/.exec(text));) { how[m[1]] = m[2] || true; text = text.slice(m[0].length); }
    return { how, text: text.replace(/\n$/, ''), name: text.trim().slice(0, 90).replace(/\n/g, ' ⏎ ') };
  });
}
/** @returns {Promise<{same: boolean, why: string}>} */
export async function compare(c, OUT) {
  const sh = c.how.sh ? 'sh' : 'bash';
  const [real, ours] = await Promise.all([one(c, `/bin/${c.how.sh ? 'bash' : sh}`, process.env.PATH, true), one(c, path.join(OUT, 'bin', sh), tools(OUT), false)]);
  const why = [];
  for (const k of ['code', 'out', 'err']) if (real[k] !== ours[k] && !(k === 'err' && c.how.errors)) why.push(`${k}:\n  real ${JSON.stringify(real[k])}\n  ours ${JSON.stringify(ours[k])}`);
  for (const f of new Set([...Object.keys(real.files), ...Object.keys(ours.files)])) if (real.files[f] !== ours.files[f]) why.push(`file ${f}:\n  real ${JSON.stringify(real.files[f])?.slice(0, 200)}\n  ours ${JSON.stringify(ours.files[f])?.slice(0, 200)}`);
  return { same: !why.length, why: why.join('\n') };
}
/** Runs a list of jobs, a few at a time. */
export async function several(list, fn, width = Math.max(4, os.availableParallelism() * 2)) { let i = 0; const out = []; await Promise.all(Array.from({ length: width }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } })); return out; }

if (process.argv[1] === fileURLToPath(import.meta.url)) { // node compare.js OUT NAME [text]: shows what differs
  const [OUT, ...names] = process.argv.slice(2); let bad = 0; let n = 0;
  for (const name of names) { const list = cases(name); const r = await several(list, (c) => compare(c, OUT)); r.forEach((x, i) => { n++; if (!x.same && !list[i].how.differs) { bad++; console.log(`✗ [${name}] ${list[i].text}\n${x.why}\n`); } else if (x.same && list[i].how.differs) console.log(`now the same: ${list[i].name}`); }); }
  console.log(`${n} comparisons, ${bad} differ`);
}
