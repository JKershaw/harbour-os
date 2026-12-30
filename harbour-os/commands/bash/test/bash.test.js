// Built from canon/harbour-os/commands.md and canon/packs/shell-commands.md (bash). Run with: node --test
import '../../test/own-path.cjs';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { build } from '../build.js';
import { build as whole } from '../../build.js';
import { cases, compare, files, root, run, several, tools } from './compare.js';

const OUT = path.join(root, 'out'); let env; let cwd;
before(async () => { await build(OUT); cwd = path.join(root, 'w'); files(cwd); env = { PATH: tools(OUT), HOME: cwd, LC_ALL: 'C.UTF-8', TZ: 'UTC' }; });
const bash = (...args) => run(path.join(OUT, 'bin/bash'), args, { cwd, env });
const starts = (line, extra = {}) => { const p = spawn(path.join(OUT, 'bin/bash'), Array.isArray(line) ? line : ['-c', line], { cwd, env: { ...env, ...extra } }); p.seen = []; const t = Date.now(); p.stdout.on('data', (d) => p.seen.push([Date.now() - t, String(d)])); p.stderr.on('data', (d) => p.seen.push([Date.now() - t, String(d)])); p.done = new Promise((r) => p.on('close', (code, signal) => r({ code, signal, ms: Date.now() - t }))); p.text = () => p.seen.map((x) => x[1]).join(''); return p; };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(20); } return false; };
const alive = (pid) => { try { process.kill(pid, 0); return !fs.existsSync('/proc') || !/\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'latin1')); } catch { return false; } };

for (const name of ['shell', 'commands', 'awkward']) test(`the same as the real bash: ${name}`, async (t) => {
  const list = cases(name); const got = await several(list, (c) => compare(c, OUT));
  for (const [i, c] of list.entries()) await t.test(c.name, () => { if (c.how.differs) assert.ok(!got[i].same, `this is the same now; take "#: differs" away (${c.how.differs})`); else assert.ok(got[i].same, got[i].why); });
});

const TICK = "node -e 'let i=0;const t=setInterval(()=>{console.log(\"tick\"+i++);if(i>5)process.exit()},150)'";
for (const [name, line] of Object.entries({ alone: TICK, 'after another command': `cd src && ${TICK}`, 'in a pipe with cat': `${TICK} | cat`, 'in a pipe with grep': `${TICK} | grep tick`, 'in a pipe with sed': `${TICK} 2>&1 | sed s/tick/tick/`, 'in a pipe with tee': `${TICK} | tee t.log`, 'in a function in a loop': `f() { ${TICK}; }; for i in 1; do f; done`, 'from a shell in a shell': `bash -c '${TICK.replaceAll("'", '"\'"').replaceAll('"\'"', "'\\''")}'`, 'through while read': `${TICK} | while read -r l; do echo "$l"; done`, 'printed by the shell itself': 'for i in 1 2 3 4 5; do echo tick$i; sleep 0.15; done' })) test(`output appears as it comes: ${name}`, async () => {
  const p = starts(line); await p.done; const times = p.seen.map((x) => x[0]); assert.match(p.text(), /tick4/); assert.ok(p.seen.length >= 3 && times.at(-1) - times[0] > 300, JSON.stringify(p.seen));
});

const STAY = "node -e 'console.log(\"pid \"+process.pid);setInterval(()=>{},1000)'";
for (const [name, line] of Object.entries({ alone: STAY, 'in a pipe': `${STAY} | cat`, 'in a list': `echo a; (cd src; ${STAY}); echo b`, 'in the background': `${STAY} & wait`, 'a group in the background': `{ ${STAY}; echo x; } & wait`, 'from a shell in a shell': `sh -c "${STAY.replace(/"/g, '\\"')}"`, 'from node': `node -e 'require("child_process").spawn("node",["-e","console.log(\\"pid \\"+process.pid);setInterval(()=>{},1000)"],{stdio:"inherit"})'` })) test(`stopping bash stops what it started: ${name}`, async () => {
  const p = starts(line); assert.ok(await until(() => /pid \d+/.test(p.text())), p.text()); const pid = Number(/pid (\d+)/.exec(p.text())[1]); p.kill('SIGTERM');
  try { assert.ok(await until(() => !alive(pid), 3000), 'it is still running'); } finally { if (alive(pid)) process.kill(pid, 'SIGKILL'); }
  const r = await p.done; assert.equal(r.signal ?? r.code, 'SIGTERM'); assert.doesNotMatch(p.text(), /b\n$/);
});

test('a program left in the background lives on when bash has ended, and bash does not wait for it', async (t_) => {
  for (const [line, e] of [['node -e "setInterval(()=>console.log(1),100)" > bg.log 2>&1 & echo $!', {}], ['cd src && node -e "setInterval(()=>console.log(1),100)" > ../bg.log 2>&1 & echo $!', {}], ['nohup node -e "setInterval(()=>console.log(1),100)" > bg.log 2>&1 & echo $!', { HARBOUR_NO_FDS: '1' }]]) {
    fs.rmSync(path.join(cwd, 'bg.log'), { force: true }); const t = Date.now(); const p = starts(line, e); const code = await new Promise((r) => p.on('exit', r)); await wait(50); assert.equal(code, 0); assert.ok(Date.now() - t < 2500); const pid = Number(p.text()); assert.ok(alive(pid)); t_.after(() => { if (alive(pid)) process.kill(pid, 'SIGKILL'); });
    assert.ok(await until(() => fs.existsSync(path.join(cwd, 'bg.log')) && fs.statSync(path.join(cwd, 'bg.log')).size > 4), 'nothing in the log'); const k = await bash('-c', `kill ${pid}`); assert.equal(k.code, 0); assert.ok(await until(() => !alive(pid)));
  }
});
test('a server in the background, a request, and kill', async () => {
  // `curl` is one of the commands beside bash, so all of them are built here.
  const all = path.join(root, 'out-all'); await whole(all);
  const r = await run(path.join(all, 'bin/bash'), ['-c', `node -e 'require("http").createServer((q,s)=>s.end("page"+q.url)).listen(45871,()=>console.log("up"))' > s.log & P=$!; until grep -q up s.log; do sleep 0.1; done; curl -s http://localhost:45871/x; echo; curl -s -o /dev/null -w '%{http_code}\\n' localhost:45871; kill $P; wait $P 2>/dev/null; echo "ended $?"`], { cwd, env: { ...env, PATH: tools(all) } }); fs.rmSync(all, { recursive: true, force: true }); assert.equal(r.out, 'page/x\n200\nended 143\n', r.err);
});
test('a trap runs when bash is stopped', async () => {
  const p = starts("trap 'echo tidy; exit 9' TERM; echo ready; while :; do sleep 0.1; done"); await until(() => /ready/.test(p.text())); p.kill('SIGTERM'); const r = await p.done; assert.equal(r.code, 9); assert.match(p.text(), /tidy/);
  const q = starts("trap 'echo bye' EXIT; echo ready; sleep 20"); await until(() => /ready/.test(q.text())); q.kill('SIGTERM'); await q.done; assert.match(q.text(), /bye/);
});
test('commands with files do not wait for an input that never ends', async () => {
  const line = 'grep a fruit.txt; sed -n 1p fruit.txt; awk "{print}" nums.txt; sort nums.txt; wc -l nums.txt; cut -c1 nums.txt; jq .name package.json; find src; ls; tr a b < nums.txt; date > /dev/null; diff nums.txt nums.txt; uniq nums.txt; head -1 nums.txt; paste nums.txt; nl nums.txt; od nums.txt; tac nums.txt; rev nums.txt; rg TODO src; basename x; seq 2; mkdir -p q; cp nums.txt q; mv q/nums.txt q/n; rm -r q; touch z; ln -sf z zz; chmod 644 z; tar cf t.tar src; gzip -kf nums.txt; du src; tree src; file nums.txt; comm nums.txt nums.txt; join nums.txt nums.txt; fold nums.txt; split nums.txt; strings nums.txt; echo finished';
  const p = starts(line); const t = setTimeout(() => p.kill('SIGKILL'), 8000); await p.done; clearTimeout(t); assert.match(p.text(), /finished\n$/);
});
test('without open files to hand to a child, as in WebContainers, the results are the same', async () => {
  const line = 'node -e "console.log(1);console.error(2)" > a.o 2> a.e; cat a.o a.e; node -p 3 >> a.o; cat a.o; node -e "console.log(4);console.error(5)" > b.o 2>&1; sort b.o; node in.mjs < nums.txt; exec > c.o; node -p 6; echo 7'; const e = { ...env, HARBOUR_NO_FDS: '1' };
  const a = await run(path.join(OUT, 'bin/bash'), ['-c', line], { cwd, env: e }); const c = fs.readFileSync(path.join(cwd, 'c.o'), 'utf8'); const b = await run('/bin/bash', ['-c', line], { cwd, env: { ...env, PATH: process.env.PATH } }); assert.deepEqual([a.out, a.err, c], [b.out, b.err, fs.readFileSync(path.join(cwd, 'c.o'), 'utf8')]);
});
test('bash -lc reads the profile, and sh and scripts with #! work from npm', async () => {
  fs.writeFileSync(path.join(cwd, '.profile'), 'export FROM_PROFILE=yes\n'); assert.equal((await bash('-lc', 'echo $FROM_PROFILE')).out, 'yes\n'); assert.equal((await bash('-c', 'echo $FROM_PROFILE')).out, '\n');
  const r = await run(path.join(OUT, 'bin/sh'), ['-c', 'npm run -s hello; ./run.sh a 3'], { cwd, env }); assert.equal(r.out, 'hello from npm\nrun: ./run.sh 2 a\n'); assert.equal(r.code, 3);
});
test("a person's own program goes before ours, and a program with an unknown option is asked instead of the library", async () => {
  const bin = path.join(cwd, 'mybin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'grep'), '#!/usr/bin/env node\nconsole.log("mine")\n', { mode: 0o755 });
  assert.equal((await run(path.join(OUT, 'bin/bash'), ['-c', 'grep x'], { cwd, env: { ...env, PATH: `${bin}:${env.PATH}` } })).out, 'mine\n');
  fs.writeFileSync(path.join(OUT, 'bin/cat'), '#!/usr/bin/env node\nconsole.log("program", process.argv[2])\n', { mode: 0o755 }); assert.equal((await bash('-c', 'cat --odd; cat nums.txt | head -1')).out, 'program --odd\n10\n'); fs.rmSync(path.join(OUT, 'bin/cat'));
});
test('bash starts quickly and is small', async () => { const t = Date.now(); await bash('-c', ':'); assert.ok(Date.now() - t < 1500); const size = fs.readdirSync(path.join(OUT, 'lib/bash')).reduce((a, f) => a + fs.statSync(path.join(OUT, 'lib/bash', f)).size, 0); assert.ok(size < 2e6, `${size}`); });
test('Ctrl+C ends what the shell does itself, and a script that is at it', async () => {
  // The shell that is typed into gives up the line and takes the next one.
  for (const line of ['sleep 30', 'sleep 30 | cat', 'x=$(sleep 30)', 'while :; do :; done', 'yes >/dev/null', 'sleep 4 & wait']) {
    const p = starts(['--norc', '-i']); p.stdin.write(`echo ready; ${line}; echo went-on\n`);
    assert.ok(await until(() => /ready\n/.test(p.text())), p.text()); await wait(200); p.kill('SIGINT'); p.stdin.end('echo st=$?\n');
    const late = setTimeout(() => p.kill('SIGKILL'), 5000); await p.done; clearTimeout(late);
    assert.match(p.text(), /st=130\n/, line); assert.doesNotMatch(p.text(), /^went-on$/m, line);
  }
  // A script ends of it, also while something of its own runs behind.
  const s = starts('sleep 10 >/dev/null 2>&1 & echo ready; sleep 30; echo went-on'); await until(() => /ready/.test(s.text())); await wait(200); s.kill('SIGINT');
  const r = await s.done; assert.equal(r.signal ?? r.code, 'SIGINT');
  const t = starts("trap 'echo caught' INT; echo ready; sleep 30; echo went-on"); await until(() => /ready/.test(t.text())); await wait(200); const from = Date.now(); t.kill('SIGINT'); await t.done;
  assert.match(t.text(), /caught\nwent-on\n/); assert.ok(Date.now() - from < 5000);
});

test('bash inside bash reads what is piped into it, also after a program in the script', async () => {
  const piped = async (args, input) => (await run(path.join(OUT, 'bin/bash'), args, { cwd, env, input })).out;
  assert.equal(await piped(['--norc', '-i'], 'bash\nbash\necho deep\nexit\necho middle\nexit\necho top\n'), 'deep\nmiddle\ntop\n');
  assert.equal(await piped(['-c', 'bash -c bash'], 'echo piped\n'), 'piped\n');
  const script = 'node -e 1\necho after\nbash -c "node -e 1"\necho more\nenv bash\necho read-by-env\n';
  assert.equal(await piped([], script), 'after\nmore\nread-by-env\n');
});

/** A terminal for a shell to be typed into: passes on what is written here, and ends when the shell has. */
const TERMINAL = `
import os, pty, select, sys
pid, fd = pty.fork()
if pid == 0: os.execv(sys.argv[1], sys.argv[1:])
while True:
    ready = select.select([0, fd], [], [])[0]
    if 0 in ready: os.write(fd, os.read(0, 4096))
    if fd in ready:
        try: data = os.read(fd, 4096)
        except OSError: break
        if not data: break
        os.write(1, data)
os.waitpid(pid, 0)
`;
const noTerminal = !fs.existsSync('/usr/bin/python3');
function typed() {
  const p = spawn('/usr/bin/python3', ['-I', '-c', TERMINAL, path.join(OUT, 'bin/bash'), '--norc', '-i'], { cwd, env: { ...env, PS1: '$ ' } });
  let text = ''; p.stdout.on('data', (d) => { text += d; });
  const late = setTimeout(() => p.kill('SIGKILL'), 30000);
  return {
    /** Types it, and waits for what it should print. */
    async say(keys, then) { const from = text.length; p.stdin.write(keys); assert.ok(await until(() => then.test(text.slice(from))), `${JSON.stringify(keys)} gave ${JSON.stringify(text.slice(from))}`); },
    async end() { p.stdin.write('exit\r'); await new Promise((r) => p.on('close', r)); clearTimeout(late); },
  };
}

test('bash inside bash reads what is typed, as deep as one likes', { skip: noTerminal }, async () => {
  const t = typed(); await t.say('', /\$ /);
  for (const n of [1, 2, 3]) await t.say(`bash\recho in-$((${n}+10))\r`, new RegExp(`in-${n + 10}`));
  await t.say('read x; echo got-$x\r', /got-\$x\r/); await wait(300); await t.say('word\r', /got-word/);
  await t.say('sleep 20\r', /sleep 20/); await wait(300); await t.say('\x03', /\$ /); await t.say('echo st-$?\r', /st-130/);
  // Ctrl+D ends the shell that is at the prompt, and the one below goes on reading
  await t.say('\x04', /\$ /); await t.say('echo back-$((1+1))\r', /back-2/);
  await t.say('exit\recho under-$((2+1))\r', /under-3/); await t.say('exit\recho top-$((3+1))\r', /top-4/);
  await t.end();
});

test('Ctrl+C never ends a job, whoever started it', { skip: noTerminal }, async () => {
  fs.writeFileSync(path.join(cwd, 'wr.js'), 'setTimeout(() => require("fs").writeFileSync(process.argv[2], "y"), 2500)\n');
  fs.writeFileSync(path.join(cwd, 'jobs.sh'), 'j() { node wr.js "$1"; }\nj j-fn & ( j j-sub ) & j j-pipe | cat & node wr.js j-node & echo up\nsleep 20\n');
  const names = ['j-fn', 'j-sub', 'j-pipe', 'j-node'];
  for (const n of names) fs.rmSync(path.join(cwd, n), { force: true });
  const t = typed(); await t.say('', /\$ /); await t.say('bash jobs.sh\r', /up\r?\n/); await wait(200); await t.say('\x03', /\$ /);
  assert.ok(await until(() => names.every((n) => fs.existsSync(path.join(cwd, n)))), names.filter((n) => !fs.existsSync(path.join(cwd, n))).join(' '));
  // A job that is brought to the front is ended, and a wait for one is only cut short
  await t.say('sleep 20 & p=$!; wait\r', /wait/); await wait(300); await t.say('\x03', /\$ /); await t.say('kill -0 $p && echo lives-$((1+1))\r', /lives-2/);
  await t.say('fg\r', /sleep 20\r?\n/); await wait(300); await t.say('\x03', /\$ /); await t.say('kill -0 $p 2>/dev/null || echo gone-$((1+1))\r', /gone-2/);
  await t.say('{ sleep 20 & echo $! > pj; } | cat\r', /cat/); await wait(500); await t.say('\x03', /\$ /); await t.say('kill -0 $(cat pj) && echo lives-$((2+1)); kill $(cat pj)\r', /lives-3/);
  await t.end();
});

test('a SIGINT that bash has to pass on is not for its jobs, and stopping bash still is', async () => {
  for (const [signal, kept] of [['SIGINT', true], ['SIGTERM', false], ['SIGHUP', false]]) {
    const p = starts('sleep 20 >/dev/null 2>&1 & echo "pid $!"; node -e "setInterval(()=>{},1000)"; echo went-on');
    assert.ok(await until(() => /pid \d+/.test(p.text())), p.text()); const pid = Number(/pid (\d+)/.exec(p.text())[1]); await wait(300); p.kill(signal);
    await p.done; await wait(100); assert.equal(alive(pid), kept, signal); assert.doesNotMatch(p.text(), /went-on/);
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
});
