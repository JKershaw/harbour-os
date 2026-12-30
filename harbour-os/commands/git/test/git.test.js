// Built from canon/harbour-os/commands.md (git). Run with: node --test
import '../../test/own-path.cjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { build } from '../build.js';
import { root, run, several } from '../../bash/test/compare.js';
import { cases, compare, onlyGit } from './compare.js';
import { hunks, lines } from '../src/diff.js';

const OUT = path.join(root, 'gitout'); const web = path.join(root, 'web'); let server; let port; const seen = [];
const env = { ...process.env, HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GITHUB_TOKEN: '', LC_ALL: 'C.UTF-8' };
const git = (args, cwd, more = {}) => run(path.join(OUT, 'bin/git'), args, { cwd, env: { ...env, ...more } }); const real = (args, cwd) => spawnSync('/usr/bin/git', args, { cwd, env, encoding: 'utf8' });
before(async () => {
  await build(OUT); onlyGit(OUT); fs.mkdirSync(web, { recursive: true }); // a server that is the real git's own
  server = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); seen.push(q.headers.authorization); if (u.pathname.includes('private') && (!q.headers.authorization || Buffer.from(q.headers.authorization.slice(6), 'base64').toString().match(/:too-old$|^someone:$/))) { r.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }); r.end(); return; } const p = spawn('/usr/bin/git', ['http-backend'], { env: { ...env, GIT_PROJECT_ROOT: web, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: u.pathname, QUERY_STRING: u.search.slice(1), REQUEST_METHOD: q.method, CONTENT_TYPE: q.headers['content-type'] ?? '', REMOTE_USER: 'me', GIT_PROTOCOL: q.headers['git-protocol'] ?? '', ...(q.headers['content-encoding'] ? { HTTP_CONTENT_ENCODING: q.headers['content-encoding'] } : {}) } }); q.pipe(p.stdin); p.stdin.on('error', () => {}); const b = []; p.stdout.on('data', (d) => b.push(d)); p.on('close', () => { const all = Buffer.concat(b); const i = all.indexOf('\r\n\r\n'); let code = 200; for (const l of all.toString('latin1', 0, i).split('\r\n')) { const [k, v] = l.split(/: (.*)/); if (k === 'Status') code = parseInt(v, 10); else if (v) r.setHeader(k, v); } r.writeHead(code); r.end(all.subarray(i + 4)); }); });
  await new Promise((r) => server.listen(0, r)); port = server.address().port; const seed = path.join(root, 'seed'); fs.mkdirSync(seed); real(['init', '-q', '-b', 'main'], seed); fs.mkdirSync(path.join(seed, 'src')); for (let i = 0; i < 40; i++) { fs.writeFileSync(path.join(seed, 'src/f.txt'), Array.from({ length: 200 }, (_, k) => `line ${k} ${k % (i + 2)}\n`).join('')); real(['add', '.'], seed); real(['-c', 'user.name=S', '-c', 'user.email=s@s', 'commit', '-qm', `change ${i}`], seed); } real(['tag', 'v1', 'HEAD~3'], seed); real(['branch', 'dev', 'HEAD~2'], seed); real(['gc', '-q'], seed); real(['clone', '-q', '--bare', seed, path.join(web, 'p.git')], root); real(['config', 'http.receivepack', 'true'], path.join(web, 'p.git'));
});
after(() => { server.closeAllConnections(); server.close(); });

test('the same as the real git', async (t) => { const list = cases(); const got = await several(list, (c) => compare(c, OUT)); for (const [i, c] of list.entries()) await t.test(c.name, () => { if (c.how.differs) assert.ok(!got[i].same); else assert.ok(got[i].same, got[i].why); }); });
test('200 random diffs are the ones git makes', () => { let seed = 7; const R = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); }; const V = ['', '  a', '}', '  }', 'foo() {', '\tx', 'return', '  return 1;', '// c']; const d = path.join(root, 'fz'); fs.mkdirSync(d); for (let k = 0; k < 200; k++) { const a = Array.from({ length: R(k % 5 ? 40 : 300) }, () => (R(4) ? V[R(V.length)] : `u${R(1000)}`)); const b = a.slice(); for (let e = 0; e <= R(8); e++) { const p = R(b.length + 1); if (R(2)) b.splice(p, R(4)); else b.splice(p, 0, ...a.slice(R(a.length + 1)).slice(0, R(6))); } const [x, y] = [a, b].map((l) => l.map((s) => `${s}\n`).join('')); fs.writeFileSync(path.join(d, 'a'), x); fs.writeFileSync(path.join(d, 'b'), y); assert.equal(hunks(lines(x), lines(y)), real(['diff', '--no-index', 'a', 'b'], d).stdout.split('\n').slice(4).join('\n')); } });
test('clone, fetch, pull and push over the network', async () => {
  const url = `http://localhost:${port}/p.git`; let r = await git(['clone', url, 'got'], root); assert.equal(r.code, 0, r.err); const dir = path.join(root, 'got'); assert.equal(real(['status', '--porcelain=v1', '-b'], dir).stdout, '## main...origin/main\n'); assert.equal(real(['fsck'], dir).status, 0); assert.equal((await git(['log', '--oneline'], dir)).out, real(['log', '--oneline'], dir).stdout); assert.equal((await git(['tag'], dir)).out, 'v1\n'); assert.equal((await git(['log', '-p', '--stat', '-3', 'dev'.replace('dev', 'origin/dev')], dir)).out, real(['log', '-p', '--stat', '-3', 'origin/dev'], dir).stdout);
  fs.writeFileSync(path.join(dir, 'new'), 'x\n'); await git(['add', '.'], dir); const id = ['-c', 'user.name=A', '-c', 'user.email=a@a']; await git([...id, 'commit', '-qm', 'mine'], dir); r = await git(['push'], dir); assert.equal(r.code, 0, r.err); assert.match(r.err, /main -> main/); assert.equal(real(['rev-parse', 'main'], path.join(web, 'p.git')).stdout, real(['rev-parse', 'HEAD'], dir).stdout); r = await git(['push', '-u', 'origin', 'HEAD:refs/heads/topic'], dir); assert.equal(r.code, 0, r.err); r = await git(['push', 'origin', '--delete', 'topic'], dir); assert.equal(r.code, 0, r.err); r = await git(['fetch'], dir); assert.equal(r.code, 0, r.err); await git(['config', 'branch.main.merge', 'refs/heads/main'], dir); assert.equal(real(['branch'], path.join(web, 'p.git')).stdout, '  dev\n* main\n');
  const later = (a, d) => run('/usr/bin/git', a, { cwd: d, env }); await later(['clone', '-q', url, 'other'], root); const o = path.join(root, 'other'); fs.writeFileSync(path.join(o, 'theirs'), 'y\n'); real(['add', '.'], o); real([...id, 'commit', '-qm', 'theirs'], o); await later(['push', '-q'], o); r = await git(['pull'], dir); assert.equal(r.code, 0, r.err); assert.match(r.out, /Fast-forward/); assert.ok(fs.existsSync(path.join(dir, 'theirs')));
  r = await git(['clone', '--depth', '1', '-b', 'dev', url, 'thin'], root); assert.equal(r.code, 0, r.err); assert.equal((await git(['log', '--oneline'], path.join(root, 'thin'))).out.split('\n').length, 2); r = await git(['clone', `http://localhost:${port}/none.git`], root); assert.equal(r.code, 128); assert.match(r.err, /not found/); assert.ok(!fs.existsSync(path.join(root, 'none')));
});
test('a key in an address is used, and is printed and written down nowhere but in the address of the remote', async () => {
  const url = `http://name:the-key@localhost:${port}/p.git`, id = ['-c', 'user.name=A', '-c', 'user.email=a@a'], dir = path.join(root, 'keyed'); const said = []; const go = async (...args) => { const r = await git([...id, ...args], dir); said.push(r.out, r.err); return r; };
  assert.equal((await git(['clone', '-q', url, 'keyed'], root)).code, 0); fs.writeFileSync(path.join(dir, 'k'), '1'); await go('add', '.'); await go('commit', '-qm', 'k1'); assert.equal((await go('push', url, 'HEAD:refs/heads/keyed')).code, 0); await go('push', url, 'HEAD:refs/heads/keyed:x'); await go('push', url, 'nothing'); await go('fetch', url, 'dev'); said.push(fs.readFileSync(path.join(dir, '.git/FETCH_HEAD'), 'utf8')); await go('pull', '--no-rebase', url, 'dev'); await go('log', '-3'); await go('fetch', url.replace('p.git', 'none.git'));
  assert.doesNotMatch(said.join('\n'), /the-key/); assert.match(said.join('\n'), /To http:\/\/localhost/);
});
test('a private project without a token says what to do, and the token goes only to github.com', async () => { const r = await git(['clone', `http://localhost:${port}/private.git`], root, { GITHUB_TOKEN: 'secret' }); assert.equal(r.code, 128); assert.match(r.err, /Authentication failed[\s\S]*GITHUB_TOKEN/); assert.ok(!seen.some((h) => h && Buffer.from(h.slice(6), 'base64').toString().includes('secret'))); });
test('without a key it asks the desktop for one to this project, and for-desktop.js answers', async () => {
  const { isFrom, answer } = await import(`data:text/javascript;base64,${fs.readFileSync(new URL('../../for-desktop.js', import.meta.url)).toString('base64')}`);
  // github.com, played by the server above, which only lets in who brings something
  const mock = path.join(root, 'mock.cjs'); fs.writeFileSync(mock, `const real = globalThis.fetch; globalThis.fetch = (u, o) => real(String(u).replace('https://github.com', 'http://localhost:${port}'), o);`);
  for (const name of ['private', 'private-too']) fs.cpSync(path.join(web, 'p.git'), path.join(web, 'me', `${name}.git`), { recursive: true });
  const folder = path.join(OUT, 'ask');
  /** Runs one git, and answers each question of it with what `token` gives for it. */
  const ask = async (args, token, { cwd = root, ...more } = {}) => {
    let over = false; const asked = []; const answered = new Set(); seen.length = 0;
    const r = git(args, cwd, { HARBOUR_ASK: 'word', NODE_OPTIONS: `--require ${mock}`, HOME: '/nonexistent', ...more }).finally(() => { over = true; });
    while (!over) {
      for (const f of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
        if (!f.endsWith('.req') || answered.has(f)) continue;
        answered.add(f);
        const text = fs.readFileSync(path.join(folder, f), 'utf8'); const want = await isFrom(text, 'word');
        assert.equal(await isFrom(text, 'other'), null);
        // Nobody can change what is asked for.
        assert.equal(await isFrom(JSON.stringify({ ...JSON.parse(text), project: 'me/else' }), 'word'), null);
        assert.equal(await isFrom(JSON.stringify({ ...JSON.parse(text), send: !want.send }), 'word'), null);
        asked.push(want);
        fs.writeFileSync(path.join(folder, f.replace('.req', '.ans')), await answer(text, typeof token === 'function' ? token(want) : token));
      }
      await new Promise((d) => setTimeout(d, 20));
    }
    const keys = [...new Set(seen.filter(Boolean).map((h) => Buffer.from(h.slice(6), 'base64').toString()))];
    return { ...await r, asked, keys, left: fs.existsSync(folder) ? fs.readdirSync(folder) : [] };
  };
  const url = 'https://github.com/me/private.git'; const read = { project: 'me/private', send: false };
  let r = await ask(['clone', url, 'asked'], 'ghp_yés'); const dir = path.join(root, 'asked');
  assert.equal(r.code, 0, r.err); assert.deepEqual([r.asked, r.keys, r.left], [[read], ['x-access-token:ghp_yés'], []]);
  r = await ask(['clone', 'https://github.com/me/private', 'no'], null); assert.equal(r.code, 128); assert.match(r.err, /Authentication failed[\s\S]*GITHUB_TOKEN/); assert.deepEqual([r.asked, r.left], [[read], []]);

  // Sending is another question, and another key.
  fs.writeFileSync(path.join(dir, 'sent'), 'x\n'); real(['add', '.'], dir); real(['-c', 'user.name=A', '-c', 'user.email=a@a', 'commit', '-qm', 'sent'], dir);
  r = await ask(['push'], 'may-send', { cwd: dir }); assert.equal(r.code, 0, r.err); assert.deepEqual([r.asked, r.keys], [[{ project: 'me/private', send: true }], ['x-access-token:may-send']]);

  // Two projects in one command: each is asked for, and gets its own key.
  real(['remote', 'add', 'too', 'https://github.com/me/private-too.git'], dir);
  r = await ask(['fetch', '--all'], (want) => `for-${want.project}`, { cwd: dir });
  assert.equal(r.code, 0, r.err); assert.deepEqual(r.asked, [read, { project: 'me/private-too', send: false }]);
  assert.deepEqual(r.keys, ['x-access-token:for-me/private', 'x-access-token:for-me/private-too']);

  // A key that somebody set is used and nothing is asked, also if it is refused.
  r = await ask(['clone', url, 'own'], 'never', { GITHUB_TOKEN: 'mine' }); assert.deepEqual([r.code, r.asked, r.keys], [0, [], ['x-access-token:mine']]);
  r = await ask(['clone', url, 'old'], 'never', { GITHUB_TOKEN: 'too-old' }); assert.deepEqual([r.code, r.asked], [128, []]);
  // With no word there is nobody to ask.
  r = await ask(['clone', url, 'alone'], 'never', { HARBOUR_ASK: '' }); assert.deepEqual([r.code, r.asked, r.left], [128, [], []]);

  // A name in the address may be only a name.
  r = await ask(['clone', 'https://someone@github.com/me/private.git', 'named'], 'fine'); assert.equal(r.code, 0, r.err); assert.deepEqual([r.asked, r.keys], [[read], ['someone:', 'x-access-token:fine']]);
});
test('a key that stands in an address is in no log', async () => {
  const r = await git(['clone', '-q', `http://name:the-key@localhost:${port}/p.git`, 'logged'], root); assert.equal(r.code, 0, r.err);
  const logs = path.join(root, 'logged/.git/logs');
  const all = fs.readdirSync(logs, { recursive: true }).map((f) => path.join(logs, f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('');
  assert.match(all, /clone: from http:\/\/localhost/); assert.doesNotMatch(all, /the-key/);
});
test('a message comes from standard input with -F -', async () => { const d = path.join(root, 'stdin'); await git(['init', '-q', d], root); const id = ['-c', 'user.name=A', '-c', 'user.email=a@a']; const r = await run(path.join(OUT, 'bin/git'), [...id, 'commit', '--allow-empty', '-qF', '-'], { cwd: d, env, input: 'one\n\ntwo\n' }); assert.equal(r.code, 0, r.err); assert.equal(real(['log', '--format=%B'], d).stdout, 'one\n\ntwo\n\n'); await run(path.join(OUT, 'bin/git'), [...id, 'tag', '-a', 'v1', '--file=-'], { cwd: d, env, input: 'mine\n' }); assert.equal(real(['tag', '-n'], d).stdout, 'v1              mine\n'); });
test('what it cannot do, it says', async () => { for (const a of [['rebase', 'main'], ['worktree', 'list'], ['hook', 'run', 'x'], ['bisect']]) { const r = await git(a, root); assert.equal(r.code, 1); assert.match(r.err, /Harbour's git/); assert.equal(r.out, ''); } for (const a of [['log', '--nonsense'], ['status', '--nonsense'], ['diff', '--nonsense']]) { const r = await git(a, path.join(root, 'seed')); assert.equal(r.code, 1); assert.match(r.err, /Harbour's git can't do .*nonsense/); } const h = path.join(root, 'seed/.git/hooks/pre-commit'); fs.writeFileSync(h, '#!/bin/sh\nexit 1\n', { mode: 0o755 }); const r = await git(['-c', 'user.name=A', '-c', 'user.email=a@a', 'commit', '--allow-empty', '-m', 'x'], path.join(root, 'seed')); assert.equal(r.code, 0); assert.match(r.err, /doesn't run hooks/); });
test('one reader that goes away ends it quietly', async () => { const r = await run('/bin/bash', ['-c', `set -o pipefail; ${path.join(OUT, 'bin/git')} log -p | head -1`], { cwd: path.join(root, 'seed'), env }); assert.equal(r.err, ''); });
