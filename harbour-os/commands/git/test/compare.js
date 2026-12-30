// Runs the same script with the real git and with ours, and compares what is printed, the exit codes, and what the real
// git then finds in the project. Cases are in cases.txt, divided by lines that say "---"; "#: differs WHY" marks known differences.
import '../../test/own-path.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, run, several } from '../../bash/test/compare.js';

const here = path.dirname(fileURLToPath(import.meta.url)); let n = 0;
export const SETUP = `git init -q -b main . && git config user.name 'Ann Lee' && git config user.email ann@example.com
c() { export GIT_AUTHOR_DATE="$((1700000000 + 100 * ++T)) +0100" GIT_COMMITTER_DATE="$((1700000000 + 100 * T)) +0100"; git commit -q -m "$1"; }; T=0
mkdir -p src/deep; printf 'one\\ntwo\\nthree\\nfour\\nfive\\nsix\\nseven\\neight\\nnine\\nten\\n' > a.txt; printf 'function a() {\\n  return 1;\\n}\\n\\nfunction b() {\\n  return 2;\\n}\\n' > src/b.js; echo deep > src/deep/c.txt; printf 'node_modules/\\n*.log\\n!keep.log\\n/dist\\n' > .gitignore
git add . ; c 'First commit'; sed -i 's/two/TWO/' a.txt; echo 'console.log(1)' >> src/b.js; git add -A; c 'Second change

With a body
of two lines'; exec 2>&1
`;
export const CHECK = '\ncd "$TOP"; if [ -d .git ]; then /usr/bin/git ls-files -s; /usr/bin/git status --porcelain; /usr/bin/git for-each-ref; /usr/bin/git log --all --format="%H %T %P %s"; /usr/bin/git fsck --no-dangling 2>&1 | grep -v "^notice"; cat .git/config; for f in $(find . -path ./.git -prune -o -type f -print | sort); do echo "== $f"; cat "$f"; done; fi\n';
export function cases() { return fs.readFileSync(path.join(here, 'cases.txt'), 'utf8').split(/^---\n/m).filter((t) => t.trim()).map((t) => { const how = {}; let text = t; for (let m; (m = /^#: (\w+) ?(.*)\n/.exec(text));) { how[m[1]] = m[2] || true; text = text.slice(m[0].length); } return { how, text, name: text.trim().slice(0, 90).replace(/\n/g, ' ⏎ ') }; }); }
export async function compare(c, OUT) {
  const one = async (bin) => { const base = path.join(root, `g${String(++n).padStart(5, '0')}`); const dir = path.join(base, 'w'); fs.mkdirSync(dir, { recursive: true }); const env = { HOME: base, TOP: dir, PATH: `${bin ? `${bin}:` : ''}${process.env.PATH}`, LC_ALL: 'C.UTF-8', TZ: 'UTC', TERM: 'dumb', GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: base, GIT_AUTHOR_DATE: '1700000000 +0100', GIT_COMMITTER_DATE: '1700000000 +0100', GITHUB_TOKEN: '' }; const r = await run('/bin/bash', ['-c', `${c.how.bare ? 'exec 2>&1\n' : SETUP}${c.text}\necho "last $?"`], { cwd: dir, env, ms: 25000 }); const k = await run('/bin/bash', ['-c', CHECK], { cwd: dir, env, ms: 25000 }); fs.rmSync(base, { recursive: true, force: true }); const clean = (s) => Buffer.from(s, 'latin1').toString().replaceAll(base, '/BASE'); return { out: clean(r.out + r.err), left: clean(k.out + k.err) }; };
  const [real, ours] = await Promise.all([one(null), one(path.join(OUT, 'bin-git'))]); const why = []; for (const k of ['out', 'left']) if (real[k] !== ours[k]) { const a = real[k].split('\n'); const b = ours[k].split('\n'); let i = 0; while (a[i] === b[i]) i++; why.push(`${k} line ${i}:\n  real ${JSON.stringify(a.slice(i, i + 4))}\n  ours ${JSON.stringify(b.slice(i, i + 4))}`); } return { same: !why.length, why: why.join('\n') };
}
/** A folder with only our git, so that everything else in a case is the computer's own. */
export function onlyGit(OUT) { const d = path.join(OUT, 'bin-git'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'git'), "#!/usr/bin/env node\nimport('../lib/git/main.mjs').then((m) => m.main());\n", { mode: 0o755 }); }
if (process.argv[1] === fileURLToPath(import.meta.url)) { const OUT = process.argv[2]; onlyGit(OUT); const list = cases(); let bad = 0; const r = await several(list, (c) => compare(c, OUT)); r.forEach((x, i) => { if (!x.same && !list[i].how.differs) { bad++; console.log(`## ${i} ${list[i].name}\n${x.why.slice(0, 900)}`); } else if (x.same && list[i].how.differs) console.log(`now the same: ${list[i].name}`); }); console.log(`${list.length} comparisons, ${bad} differ`); }
