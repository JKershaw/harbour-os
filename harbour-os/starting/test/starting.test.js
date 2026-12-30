// Built from canon/harbour-os/starting.md and canon/parts.md: what Starting decides, and what the server answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { pretendGithub } from '../try/parts/permissions/stand-ins/github.js';
import { handle, serve } from '../server.js';
import { createSequence } from '../sequence.js';
import { createStall, howFar, waitingFor } from '../slow.js';
import { wouldLose } from '../losing.js';
import { describeFailure, checkBrowser } from '../failure.js';
import { handedOut, mergeNeeds, unlistedNames } from '../build-rules.js';
import { putCommands } from '../commands.js';

/** Parts that only write down what they were asked. */
function parts({ strange = false, welcome = true, saveFails = false, alive = true } = {}) {
  const calls = [];
  const note = (name, result) => async (...args) => {
    calls.push(args.length && name === 'bringBack' ? `${name} ${args[0].start}` : name);
    return result;
  };
  const all = {
    files: {
      lock: note('lock'), loadFiles: note('loadFiles'), loadRecords: note('loadRecords', { welcome, strange }), startSaving: note('startSaving'),
      save: async () => {
        calls.push('save');
        if (saveFails) throw Object.assign(new Error('The disk is full.'), { code: 'failed' });
      },
    },
    runtime: { start: note('runtime.start'), stop: note('runtime.stop'), files: { list: async () => (alive ? [] : Promise.reject(new Error('gone'))) } },
    apps: { setUp: note('setUp') },
    programs: { bringBack: note('bringBack'), stopAll: note('stopAll') },
    desktop: { open: (shows) => calls.push(`open ${shows.screen}`), notice() {} },
  };
  const hooks = { say() {}, ready: (value) => calls.push(`ready ${value}`), putCommands: note('commands'), fail: (failure) => calls.push(`fail ${failure.phase}`) };
  return { calls, sequence: createSequence(all, hooks), all };
}

const AFTER_RUNTIME = ['runtime.start', 'loadFiles', 'commands'];

test('starting goes in the order the parts agreed on', async () => {
  const { calls, sequence } = parts();
  assert.equal(await sequence.start(), true);
  assert.deepEqual(calls, ['lock', ...AFTER_RUNTIME, 'loadRecords', 'setUp', 'ready true', 'open welcome', 'bringBack true', 'startSaving']);
});

test('programs out of a brought-back file are not started', async () => {
  const { calls, sequence } = parts({ strange: true, welcome: false });
  await sequence.start();
  assert.ok(calls.includes('bringBack false'));
  assert.ok(!calls.includes('open welcome'));
});

test('Welcome doesn’t open at /stack, also on a first visit', async () => {
  const { calls, all } = parts();
  const sequence = createSequence(all, { say() {}, ready() {}, putCommands: async () => {}, fail() {}, atStack: true });
  assert.equal(await sequence.start(), true);
  assert.ok(!calls.includes('open welcome'));
});

test('a start that fails says where, and saves nothing', async () => {
  const { calls, sequence, all } = parts();
  all.files.loadFiles = async () => Promise.reject(new Error('broken'));
  assert.equal(await sequence.start(), false);
  assert.equal(calls.at(-1), 'fail files');
  assert.ok(!calls.includes('startSaving'));
  assert.equal(sequence.atRisk(), false);
});

test('a restart is the same without the lock and the records', async () => {
  const { calls, sequence } = parts();
  await assert.rejects(sequence.restart(), { code: 'not_ready' });
  await sequence.start();
  calls.length = 0;
  await Promise.all([sequence.restart(), sequence.restart()]);
  assert.deepEqual(calls, ['ready false', 'stopAll', 'save', 'runtime.stop', ...AFTER_RUNTIME, 'setUp', 'ready true', 'bringBack true', 'startSaving']);
});

test('a restart fails if saving does, and the programs come back', async () => {
  const { calls, sequence } = parts({ saveFails: true });
  await sequence.start();
  calls.length = 0;
  await assert.rejects(sequence.restart(), { code: 'failed', message: 'The disk is full.' });
  assert.deepEqual(calls, ['ready false', 'stopAll', 'save', 'ready true', 'bringBack true']);
  calls.length = 0;
  await sequence.restart({ unsaved: true });
  assert.ok(calls.includes('runtime.stop') && calls.includes('loadFiles'));
});

test('a restart while the programs are still coming back keeps saving off until its own files are in', async () => {
  const { calls, sequence, all } = parts();
  let release;
  const usual = all.programs.bringBack;
  all.programs.bringBack = () => new Promise((done) => (release = done));
  const first = sequence.start();
  while (!release) await new Promise((done) => setImmediate(done));
  const finishFirst = release;
  let loaded;
  all.files.loadFiles = () => new Promise((done) => (loaded = done));
  all.programs.bringBack = usual;
  const second = sequence.restart();
  while (!loaded) await new Promise((done) => setImmediate(done));
  finishFirst();
  await first;
  assert.ok(!calls.includes('startSaving'));
  loaded();
  await second;
  assert.equal(calls.filter((call) => call === 'startSaving').length, 1);
});

test('the browser asks first only when something would be lost', () => {
  const ask = (program, text = '') => wouldLose({ saved: 'saved', programs: [{ state: 'running', pages: [], ...program }], textOf: () => text });
  const page = [{ port: 4001 }];
  const saved = (how) => wouldLose({ saved: how, programs: [], textOf: () => '' });
  assert.deepEqual(['saving', 'not saved', 'without packages', 'saved'].map(saved), [true, true, false, false]);
  assert.equal(ask({ app: 'terminal' }, '~/\r\n❯ '), false, 'a shell at its prompt');
  assert.equal(ask({ app: 'terminal' }, '~/\r\n❯ sleep 30\r\r\n'), true, 'a command that is running');
  assert.equal(ask({ app: 'terminal', pages: page }, 'listening'), true, 'a typed server is not run again');
  assert.equal(ask({ app: 'terminal', line: 'node s.js', pages: page }), false);
  assert.equal(ask({ app: 'terminal', line: 'npm test' }), true);
  assert.equal(ask({ app: 'hello', pages: page }), false);
  assert.equal(ask({ app: 'claude-code' }), true);
  assert.equal(ask({ app: 'claude-code', state: 'stopped' }), false);
});

test('a failed start is told apart', async () => {
  const win = (isolated, coep) => ({
    isSecureContext: true, crossOriginIsolated: isolated, location: { href: 'x' }, indexedDB: {}, WebAssembly, navigator: { locks: {}, serviceWorker: {} },
    fetch: async () => ({ headers: new Headers(coep ? { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': coep } : {}) }),
  });
  assert.equal(await checkBrowser(win(true)), null);
  assert.equal(await checkBrowser(win(false, 'credentialless')), 'browser');
  assert.equal(await checkBrowser(win(false, null)), 'headers');
  assert.equal(await checkBrowser({ isSecureContext: false }), 'insecure');
  assert.match(describeFailure({ phase: 'runtime', error: new Error('x'), took: 30_000 }).title, /couldn’t be reached/);
  const slow = Object.assign(new Error('The runtime didn’t start within 30 seconds. Check your network, then reload the page.'), { code: 'ENETUNREACH' });
  assert.deepEqual(describeFailure({ phase: 'runtime', error: slow }).what, [slow.message]);
  assert.match(describeFailure({ phase: 'runtime', error: new Error('No memory'), took: 100 }).what[0], /^No memory\.$/);
});

test('a card says nothing that is meant for whoever wrote the code', () => {
  const printed = new Error('\x1b[31mError\x1b[0m: ENOENT library-rest.bin\n    at Object.open (node:fs:12:3)\n  code: \x1b[32m\'ENOENT\'\x1b[39m');
  const card = describeFailure({ phase: 'runtime', error: printed, took: 200 });
  assert.equal(card.title, 'The runtime couldn’t be reached');
  assert.doesNotMatch(card.what.join(' '), /node:|\x1b|\[3\dm| at /);
  assert.match(card.what.join(' '), /Check your network, then reload/);
  for (const phase of ['page', 'runtime', 'files', 'records', 'apps', 'commands', 'lock']) {
    const { what } = describeFailure({ phase, error: new TypeError('crypto.randomUUID is not a function') });
    assert.doesNotMatch(what.join(' '), /randomUUID/, phase);
  }
  assert.equal(describeFailure({ phase: 'files', error: new Error('This browser has no room left') }).what[0], 'This browser has no room left.');
});

test('a full browser is said on the card, whatever was being done', () => {
  const full = new DOMException('', 'QuotaExceededError');
  for (const phase of ['lock', 'runtime', 'files', 'commands', 'records', 'apps', 'stop', 'page']) {
    const { title, what } = describeFailure({ phase, error: full, took: 30_000 });
    assert.equal(title, 'This browser has no room left', phase);
    assert.match(what.join(' '), /Make room/);
  }
  assert.doesNotMatch(describeFailure({ phase: 'lock', error: new DOMException('broken', 'UnknownError') }).title, /room/);
});

test('a restart that a full browser stops says so', async () => {
  const { sequence, all } = parts();
  await sequence.start();
  all.runtime.start = async () => { throw new DOMException('', 'QuotaExceededError'); };
  await assert.rejects(sequence.restart(), { code: 'failed', message: /no room left/ });
});

test('the browser asks while something typed in Files isn’t saved', () => {
  assert.equal(wouldLose({ saved: 'saved', typed: ['/home/me/a.txt'], programs: [], textOf: () => '' }), true);
  assert.equal(wouldLose({ saved: 'saved', typed: [], programs: [], textOf: () => '' }), false);
});

test('the build stops at a name that is not in the list of looks', () => {
  const look = ':root { --text: #000; }';
  const sources = [{ file: 'a.css', text: 'p { color: var(--text); width: var(--own) } .a { --own: 1px } /* var(--old) */' }, { file: 'b.css', text: 'p { color: var( --txet, red) }' }];
  assert.deepEqual(unlistedNames(look, sources), [{ name: '--txet', file: 'b.css' }]);
});

test('a page of its own is handed out without dot files, tests and stand-ins', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-handed-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const name of ['package.json', 'server.js', 'art/a.png', 'files.json', '.gitignore', 'art/.DS_Store', '.git/config', 'node-in-a-tab/own.css', 'game.test.js', 'page.browser.js', 'test/a.js', 'stand-in/b.js', 'stand-ins/c.js', 'node_modules/d.js']) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), '');
  }
  assert.deepEqual(handedOut(folder), ['art/a.png', 'package.json', 'server.js']);
});

test('needs are put together, and the newer version wins', () => {
  const { needs, notes } = mergeNeeds([{ part: 'a', needs: { x: '1.9.0' } }, { part: 'b', needs: { x: '1.10.0', y: '2.0.0' } }]);
  assert.deepEqual(needs, { x: '1.10.0', y: '2.0.0' });
  assert.equal(notes.length, 1);
});

test('the commands go in with for-node last, and are made runnable', async () => {
  const written = [];
  let ran;
  const runtime = {
    files: { makeFolder: async () => {}, write: async (file) => written.push(file), remove: async () => {} },
    run: async (what) => ((ran = what), { onOutput() {}, ended: Promise.resolve({ code: 0 }) }),
  };
  await putCommands(runtime, { folders: ['bin', 'lib'], files: { 'bin/ls': 'x', 'lib/for-node.cjs': 'y', 'lib/a.js': 'z' } });
  assert.equal(written.at(-2), '/home/me/.harbour-os/lib/for-node.cjs');
  assert.equal(written.length, 4);
  assert.equal(ran.command, 'node');
});

test('the server sends the headers, and only hashed files for a year', async (t) => {
  // A copy with a `dist` of its own, so that nothing has to be built.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-server-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, 'dist', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'dist', 'index.html'), 'page');
  fs.writeFileSync(path.join(folder, 'dist', 'stack.html'), 'stack');
  fs.writeFileSync(path.join(folder, 'dist', 'version.json'), '{"version":"abc"}');
  fs.writeFileSync(path.join(folder, 'dist', 'assets', 'harbour-ABCDEF12.js'), 'x');
  fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}');
  for (const name of ['server.js', 'github.js']) fs.cpSync(new URL(`../${name}`, import.meta.url), path.join(folder, 'starting', name));
  fs.writeFileSync(path.join(folder, 'dist', 'harbour-bridge.mjs'), "const at = '__HARBOUR_ADDRESS__', too = '__HARBOUR_ADDRESS__';");
  const { serve } = await import(path.join(folder, 'starting', 'server.js'));
  t.mock.method(console, 'log', () => {});
  const server = serve(0);
  t.after(() => server.close());
  await new Promise((done) => server.once('listening', done));
  const get = (url, init) => fetch(`http://127.0.0.1:${server.address().port}${url}`, init);

  const page = await get('/?workspace=abc');
  assert.equal(await page.text(), 'page');
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'credentialless');
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  // Chrome's token says itself what it is for: 69 bytes, and then the words.
  const token = JSON.parse(Buffer.from(page.headers.get('origin-trial'), 'base64').subarray(69));
  assert.deepEqual([token.origin, token.feature], ['https://os.harbour.cat:443', 'WebMCP']);
  assert.equal((await get('/', { headers: { 'if-none-match': page.headers.get('etag') } })).status, 304);
  const stack = await get('/stack?workspace=abc');
  assert.equal(await stack.text(), 'stack');
  const without = (answer) => [...answer.headers].filter(([name]) => !['etag', 'date', 'content-length'].includes(name));
  assert.deepEqual(without(stack), without(page));
  assert.match((await get('/assets/harbour-ABCDEF12.js')).headers.get('cache-control'), /max-age=31536000/);
  assert.deepEqual(await (await get('/api/version')).json(), { version: 'abc' });
  const missing = await get('/nothing');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('cross-origin-embedder-policy'), 'credentialless');
  assert.equal((await get('/%2e%2e%2fserver.js')).status, 404);
  const bridge = async (headers) => {
    const answer = await new Promise((done, failed) => http.get({ port: server.address().port, path: '/harbour-bridge.mjs', headers }, done).on('error', failed));
    let code = '';
    for await (const piece of answer) code += piece;
    return [answer.statusCode, code, answer.headers.etag];
  };
  const says = (address) => `const at = '${address}', too = '${address}';`;
  const here = await bridge({ host: 'localhost:3000' });
  assert.deepEqual(here.slice(0, 2), [200, says('http://localhost:3000')]);
  const there = await bridge({ host: 'Harbour.Example:443', 'x-forwarded-proto': 'https' });
  assert.deepEqual(there.slice(0, 2), [200, says('https://harbour.example')]);
  assert.notEqual(here[2], there[2]);
  assert.equal((await bridge({ host: 'harbour.example' }))[1], says('https://harbour.example'));
  assert.equal((await bridge({ host: "a'+alert(1)+'" }))[0], 400);
  // With the relay off, no WebSocket is taken.
  const status = await new Promise((done, failed) => {
    const asked = http.request({ port: server.address().port, path: '/', headers: { connection: 'Upgrade', upgrade: 'websocket' } }, (answer) => { answer.resume(); done(answer.statusCode); });
    asked.on('error', failed);
    asked.end();
  });
  assert.equal(status, 404);
});

test('every request for stack.harbour.cat is sent on to /stack', async (t) => {
  const server = serve(0);
  t.after(() => server.close());
  await new Promise((done) => server.once('listening', done));
  const ask = (path, { method = 'GET', headers = {} } = {}) => new Promise((done, failed) => {
    const request = http.request({ port: server.address().port, path, method, headers: { host: 'stack.harbour.cat', ...headers } }, (answer) => { answer.resume(); done(answer); });
    request.on('upgrade', failed).on('error', failed).end();
  });
  const all = [
    ask('/'), ask('/stack'), ask('/any/path?q=1'), ask('/auth/github/start'), ask('/relay/word', { method: 'POST' }), ask('/%'),
    ask('/', { headers: { host: 'Stack.Harbour.Cat.:443', 'x-forwarded-proto': 'http' } }),
    ask('/socket', { headers: { connection: 'Upgrade', upgrade: 'websocket' } }),
    ask('/', { headers: { expect: 'something' } }),
  ];
  for (const answer of await Promise.all(all)) {
    assert.deepEqual([answer.statusCode, answer.headers.location], [307, 'https://os.harbour.cat/stack']);
    assert.equal(answer.headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(answer.headers['cross-origin-embedder-policy'], 'credentialless');
  }
});

test('the server signs people in with GitHub, and keeps nothing', async (t) => {
  const gh = pretendGithub();
  const base = `http://localhost:${await gh.listen()}`;
  t.after(() => gh.close());
  const set = { TEST_GITHUB: base, GITHUB_APP_CLIENT_ID: 'Iv1.pretend', GITHUB_APP_CLIENT_SECRET: 'pretend-secret' };
  t.after(() => { for (const name of Object.keys(set)) delete process.env[name]; });
  const server = http.createServer((req, res) => handle(req, res));
  t.after(() => server.close());
  await new Promise((done) => server.listen(0, done));
  const own = `http://localhost:${server.address().port}`;
  const ask = (where, init) => fetch(`${own}/auth/github/${where}`, { redirect: 'manual', ...init });

  assert.deepEqual(await (await ask('')).json(), { ready: false });
  assert.equal((await ask('start')).status, 503);
  Object.assign(process.env, set);
  const ready = await ask('');
  assert.deepEqual(await ready.json(), { ready: true });
  assert.equal(ready.headers.get('cross-origin-opener-policy'), 'same-origin');

  // The App ID in the place of the Client ID.
  process.env.GITHUB_APP_CLIENT_ID = '123456';
  const wrong = await (await ask('')).json();
  assert.equal(wrong.ready, false);
  assert.match(wrong.why, /App ID.*Client ID/);
  assert.equal((await ask('start')).status, 503);
  const said = t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  const another = serve(0);
  await new Promise((listening) => another.once('listening', listening));
  another.close();
  assert.match(said.mock.calls[0].arguments[0], /GITHUB_APP_CLIENT_ID is the App ID/);
  Object.assign(process.env, set);

  const first = new URL((await ask('start?choose=1')).headers.get('location'));
  assert.equal(first.pathname, '/apps/harbour-os/installations/new');
  const start = await ask('start');
  const to = new URL(start.headers.get('location'));
  assert.deepEqual([to.pathname, to.searchParams.get('client_id'), to.searchParams.get('redirect_uri')], ['/login/oauth/authorize', 'Iv1.pretend', `${own}/auth/github/callback`]);
  const cookie = start.headers.get('set-cookie');
  assert.match(cookie, /; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
  const mine = { headers: { cookie: cookie.split(';')[0] } };
  const back = (await fetch(to, { redirect: 'manual' })).headers.get('location').split('/').at(-1);
  const answerIn = async (response) => JSON.parse(/const answer = (.*);/.exec(await response.text())[1]);

  assert.deepEqual(await answerIn(await ask(back)), { error: 'bad_state' }, 'without the cookie');
  const done = await ask(back, mine);
  assert.equal(done.headers.get('cache-control'), 'no-store');
  const given = await answerIn(done);
  assert.deepEqual([given.token.slice(0, 4), given.renew.slice(0, 4)], ['ghu_', 'ghr_']);
  assert.ok(Math.abs(given.ends - Date.now() - 28_800_000) < 5000);
  assert.deepEqual(gh.it.asked.at(-1).body.split('&').map((one) => one.split('=')[0]), ['client_id', 'client_secret', 'code', 'redirect_uri']);
  assert.deepEqual(await answerIn(await ask(back, mine)), { error: 'bad_state' }, 'good once');

  const renew = (word, origin) => ask('renew', { method: 'POST', headers: { origin }, body: JSON.stringify({ renew: word }) });
  assert.equal((await renew(given.renew, 'https://elsewhere.example')).status, 403);
  const again = await renew(given.renew, own);
  assert.equal(again.status, 200);
  assert.notEqual((await again.json()).token, given.token);
  const refused = await renew(given.renew, own);
  assert.deepEqual([refused.status, await refused.json()], [400, { error: 'bad_refresh_token' }]);
  // A mistake of whoever runs the server ends nobody's connection.
  for (const error of ['Not Found', 'incorrect_client_credentials']) {
    gh.it.refuses = error;
    const answer = await renew('x', own);
    assert.deepEqual([answer.status, await answer.json()], [502, { error }]);
  }
  gh.it.refuses = null;

  const narrow = async (given, origin = own) => {
    const answer = await ask('narrow', { method: 'POST', headers: { origin }, body: JSON.stringify(given) });
    return [answer.status, await answer.json()];
  };
  const wanted = { token: 'ghu_1', project: 'me/bakery', send: false };
  const [status, key] = await narrow(wanted);
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(key), ['token', 'ends']);
  assert.ok(Math.abs(key.ends - Date.now() - 28_800_000) < 5000);
  assert.deepEqual(gh.it.scoped, { access_token: 'ghu_1', target: 'me', repositories: ['bakery'], permissions: { contents: 'read' } });
  await narrow({ ...wanted, send: true });
  assert.deepEqual(gh.it.scoped.permissions, { contents: 'write' });
  assert.deepEqual(await narrow(wanted, 'https://elsewhere.example'), [403, { error: 'wrong_origin' }]);
  for (const bad of [{ token: '' }, { project: 'bakery' }, { project: 'me/..' }, { project: 'me/a/b' }, { send: 'yes' }]) assert.deepEqual(await narrow({ ...wanted, ...bad }), [400, { error: 'bad_input' }], JSON.stringify(bad));
  assert.deepEqual(await narrow({ ...wanted, token: 'pasted' }), [400, { error: 'Not Found' }]);
  assert.deepEqual(await narrow({ ...wanted, project: 'me/other' }), [400, { error: 'Validation Failed' }]);
  process.env.GITHUB_APP_CLIENT_SECRET = 'wrong';
  assert.deepEqual(await narrow(wanted), [502, { error: 'incorrect_client_credentials' }]);
  Object.assign(process.env, set);
  assert.equal((await ask('narrow')).status, 405);

  gh.it.down = true;
  assert.equal((await renew('x', own)).status, 502);
});

// ---- The relay

const HOSTS = 'platform.claude.com,api.anthropic.com';
let alone = null;
/**
 * `relay.js` in a folder of its own, with a list of apps' sites that the test chooses, whatever Apps has next to us.
 * `apps` is the text of `apps/relay.json`, or `null` for none. It is read once, so each copy is loaded afresh.
 */
async function relayWith(t, apps) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-relay-'));
  const gone = () => fs.rmSync(folder, { recursive: true, force: true });
  if (t) t.after(gone);
  else process.once('exit', gone);
  for (const name of ['starting', 'apps', 'node_modules']) fs.mkdirSync(path.join(folder, name));
  fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}');
  fs.copyFileSync(new URL('../relay.js', import.meta.url), path.join(folder, 'starting', 'relay.js'));
  const ws = path.dirname(createRequire(import.meta.url).resolve('ws/package.json'));
  fs.symlinkSync(ws, path.join(folder, 'node_modules', 'ws'), 'dir');
  if (apps !== null) fs.writeFileSync(path.join(folder, 'apps', 'relay.json'), apps);
  return import(pathToFileURL(path.join(folder, 'starting', 'relay.js')));
}

/** A server with only the relay in it, and a service behind it that says back what it hears. */
async function withRelay(limits, work, relayed = HOSTS, { env = {}, also = [], resolve, module } = {}) {
  const net = await import('node:net');
  const http = await import('node:http');
  const { answerRelay, openRelay, LIMITS } = module ?? await (alone ??= relayWith(null, '[]'));
  const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
  const echo = net.createServer((socket) => { socket.on('error', () => {}); socket.on('data', (bytes) => (bytes.equals(Buffer.from('end')) ? socket.end() : socket.write(bytes))); });
  const to = await listen(echo);
  const before = { ...process.env };
  Object.assign(process.env, { RELAY: relayed, TEST_RELAY: [...HOSTS.split(','), ...also].map((host) => `${host}=127.0.0.1:${to}`).join(','), ...env });
  const server = http.createServer((req, res) => { if (!answerRelay(req, res, (q, s, status, headers, body) => { s.writeHead(status, headers); s.end(body); })) res.end('else'); });
  openRelay(server, { ...LIMITS, ...limits }, resolve);
  const at = `127.0.0.1:${await listen(server)}`;
  const own = { method: 'POST', headers: { origin: `http://${at}` } };
  const word = async (token) => (await (await fetch(`http://${at}/relay/word`, { ...own, ...(token && { body: JSON.stringify({ token }) }) })).json()).word;
  /** Opens one, and gives what comes: the pieces in the order of their numbers, and how it closes. */
  const open = (query, headers) => new Promise((resolve) => {
    const socket = new WebSocket(`ws://${at}/relay/?${new URLSearchParams(query)}`, headers && { headers });
    socket.binaryType = 'arraybuffer';
    const one = { socket, pieces: [], closed: null };
    one.ended = new Promise((done) => { socket.onclose = ({ code, reason }) => { one.closed = [code, reason]; done(one.closed); resolve(one); }; });
    socket.onmessage = ({ data }) => one.pieces.push([new DataView(data).getUint32(0), Buffer.from(data.slice(4)).toString()]);
    socket.onopen = () => setTimeout(resolve, 60, one);
    socket.onerror = () => setTimeout(() => { one.closed ??= [1006, '']; resolve(one); }, 100); // some versions of Node don't say that it closed
  });
  try { await work({ at, own, word, open }); } finally {
    server.close(); server.closeAllConnections(); echo.close();
    for (const name of ['RELAY', 'TEST_RELAY', ...Object.keys(env)]) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name];
  }
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('the relay gives a word to our own page only, and connects only with one, and only to its hosts', async () => {
  await withRelay({}, async ({ at, own, word, open }) => {
    assert.deepEqual(await (await fetch(`http://${at}/relay/`)).json(), { hosts: HOSTS.split(',') });
    for (const headers of [{}, { origin: 'https://example.org' }, { origin: 'null' }, { origin: `http://${at}`, 'sec-fetch-site': 'cross-site' }]) assert.equal((await fetch(`http://${at}/relay/word`, { method: 'POST', headers })).status, 403, JSON.stringify(headers));
    const { word: one, ends, owner } = await (await fetch(`http://${at}/relay/word`, own)).json();
    assert.equal(owner, false);
    assert.ok(Math.abs(ends - Date.now() - 24 * 3600_000) < 5000);
    assert.equal((await fetch(`http://${at}/relay/word`)).status, 405);
    const old = `${(Date.now() - 1000).toString(36)}${one.slice(one.indexOf('.'))}`;
    for (const bad of ['', 'x', old, `${one}x`]) assert.equal((await (await open({ to: 'platform.claude.com', word: bad })).ended)[0], 4001, bad);
    assert.equal((await open({ to: 'example.org', word: one })).closed?.[0], 4003);
    assert.equal((await open({ to: 'platform.claude.com:22', word: one })).closed?.[0], 4003);
    const good = await open({ to: 'platform.claude.com', word: await word() });
    assert.equal(good.closed, null);
    good.socket.send(Buffer.from('hello'));
    await pause(50);
    good.socket.send(Buffer.from('end'));
    await pause(50);
    assert.deepEqual(good.pieces, [[0, 'hello'], [1, '']]);
    good.socket.close();
  });
});

test('the relay is off unless it is switched on, and won’t be tried out in production', async () => {
  await withRelay({}, async ({ at, own, open }) => {
    assert.deepEqual(await (await fetch(`http://${at}/relay/`)).json(), { hosts: [] });
    const answer = await fetch(`http://${at}/relay/word`, own);
    assert.equal(answer.ok, false);
    assert.ok(!('word' in await answer.json()));
    assert.equal((await open({ to: 'platform.claude.com', word: '' })).closed[0], 1006, 'it doesn’t even open');
  }, '');
  Object.assign(process.env, { TEST_RELAY: 'a=127.0.0.1:1', NODE_ENV: 'production' });
  try { assert.throws(() => serve(0), /TEST_RELAY/); } finally { delete process.env.TEST_RELAY; delete process.env.NODE_ENV; }
});

test('the relay has limits, and writes down only how many there were', async () => {
  const said = [];
  const railway = process.env.RAILWAY_ENVIRONMENT_NAME;
  process.env.RAILWAY_ENVIRONMENT_NAME = 'production'; // only there is `X-Real-IP` believed
  const { log } = console;
  let talk;
  console.log = (...all) => said.push(all.join(' '));
  try {
    await withRelay({ each: 2, all: 3, idle: 1000, longest: 3000, hour: 2000 }, async ({ word, open }) => {
      const query = { to: 'api.anthropic.com', word: await word() };
      const from = (address) => ({ 'x-real-ip': address });
      // One of them talks from the start, and is ended for its age. The others for their silence.
      const a = await open(query, from('1.1.1.1'));
      talk = setInterval(() => { if (a.socket.readyState === 1) a.socket.send(Buffer.from('x')); }, 50);
      const b = await open(query, from('1.1.1.1'));
      assert.deepEqual([a.closed, b.closed, (await open(query, from('1.1.1.1'))).closed?.[0]], [null, null, 4029]);
      assert.equal((await open(query, from('2.2.2.2'))).closed, null);
      assert.equal((await open(query, from('3.3.3.3'))).closed?.[0], 4029, 'all together');
      assert.equal((await b.ended)[0], 4008);
      assert.equal(a.closed, null);
      assert.match((await a.ended)[1], /an hour/);
      const again = await open(query, from('1.1.1.1'));
      assert.equal(again.closed, null, 'there is room again');
      again.socket.close();
    });
  } finally {
    clearInterval(talk); console.log = log;
    if (railway === undefined) delete process.env.RAILWAY_ENVIRONMENT_NAME; else process.env.RAILWAY_ENVIRONMENT_NAME = railway;
  } // a timer that is left would keep a failed test from ever ending
  assert.equal(said[0], 'Relay: 3 to api.anthropic.com');
  assert.ok(!/1\.1\.1\.1|word/.test(said.join()));
});

test('anywhere but behind Railway, what `X-Real-IP` says doesn’t count', async () => {
  const railway = process.env.RAILWAY_ENVIRONMENT_NAME;
  delete process.env.RAILWAY_ENVIRONMENT_NAME;
  const { log } = console;
  console.log = () => {};
  try {
    await withRelay({ each: 2, all: 10, idle: 1000, longest: 3000, hour: 60_000 }, async ({ word, open }) => {
      const query = { to: 'api.anthropic.com', word: await word() };
      const all = [];
      for (let i = 1; i <= 3; i++) all.push(await open(query, { 'x-real-ip': `${i}.${i}.${i}.${i}` }));
      assert.deepEqual(all.map((one) => one.closed?.[0] ?? null), [null, null, 4029]);
      for (const one of all) one.socket.close();
    });
  } finally {
    console.log = log;
    if (railway !== undefined) process.env.RAILWAY_ENVIRONMENT_NAME = railway;
  }
});

test('the relay goes further for the owner of the server, and for nobody else', async () => {
  const http = await import('node:http');
  const asked = [];
  let down = false;
  const logins = { 'Bearer mine': 'SomeBody', 'Bearer theirs': 'somebody-else' };
  const github = http.createServer((req, res) => {
    asked.push(req.url);
    const login = logins[req.headers.authorization];
    res.writeHead(down ? 500 : login ? 200 : 401).end(JSON.stringify(login ? { login } : {}));
  });
  await new Promise((done) => github.listen(0, '127.0.0.1', done));
  const env = { TEST_GITHUB: `http://127.0.0.1:${github.address().port}`, OWNER: 'somebody' };
  const says = async (at, own, token) => (await (await fetch(`http://${at}/relay/word`, { ...own, body: JSON.stringify({ token }) })).json()).owner;
  const goes = async (open, to, word) => {
    const one = await open({ to, word });
    one.socket.close();
    return one.closed?.[0] ?? 'open';
  };
  try {
    await withRelay({}, async ({ at, own, word, open }) => {
      assert.deepEqual([await says(at, own, 'mine'), await says(at, own, 'theirs'), await says(at, own, undefined)], [true, false, false]);
      const mine = await word('mine');
      assert.equal(await goes(open, 'example.org', mine), 'open');
      assert.equal(await goes(open, 'api.anthropic.com', mine), 'open');
      for (const token of [undefined, 'theirs', 'wrong', 'with space', 'x'.repeat(2000)]) {
        const less = await word(token);
        assert.equal(await goes(open, 'example.org', less), 4003, String(token));
        assert.equal(await goes(open, 'api.anthropic.com', less), 'open', String(token));
        // Nobody can make a word go further by writing into it.
        const [ends, random, signed] = less.split('.');
        assert.equal(await goes(open, 'example.org', `${ends}.${random}.every.${signed}`), 4001);
      }
      down = true;
      assert.equal(await goes(open, 'example.org', await word('mine')), 4003, 'GitHub can’t be asked');
      down = false;
      assert.ok(asked.every((url) => url === '/user'));
    }, HOSTS, { env, also: ['example.org'] });
    asked.length = 0;
    await withRelay({}, async ({ word, open }) => {
      assert.equal(await goes(open, 'example.org', await word('mine')), 4003);
      assert.equal(asked.length, 0, 'without OWNER nothing is asked');
    }, HOSTS, { env: { ...env, OWNER: '' }, also: ['example.org'] });
    // Without RELAY it is off, for the owner too.
    await withRelay({}, async ({ word }) => assert.equal(await word('mine'), undefined), '', { env });
  } finally {
    github.close();
    github.closeAllConnections();
  }
});

test('the relay never connects into the server’s own network', async () => {
  const { isInside } = await import('../relay.js');
  const inside = ['0.0.0.0', '10.1.2.3', '100.64.0.1', '100.100.100.200', '127.0.0.1', '127.9.9.9', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '192.0.0.8', '198.18.0.1', '224.0.0.1', '255.255.255.255', '168.63.129.16',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::a00:1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '2001::1', '2001:db8::1', '2002:7f00:1::', '3fff::1', 'not an address'];
  for (const address of inside) assert.equal(isInside(address), true, address);
  for (const address of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '1.1.1.1', '2606:4700::1111', '2a00:1450:4001::200e']) assert.equal(isInside(address), false, address);

  // A name in `RELAY` that leads here is no exception. This look-up is the computer's own.
  await withRelay({}, async ({ word, open }) => {
    const one = await open({ to: 'localhost', word: await word() });
    assert.deepEqual(await one.ended, [4003, 'that name leads into our own network']);
    for (const to of ['127.0.0.1', '127.1', '2130706433', '0x7f.0.0.0x1', '::1', '[::1]', 'a.example:22', 'a@b', 'a/b', '']) {
      assert.equal((await open({ to, word: await word() })).closed?.[0], 4003, to);
    }
  }, 'localhost,127.0.0.1,127.1,2130706433');

  // One address inside is enough, among others that are outside.
  const looked = [];
  const resolve = async (name) => { looked.push(name); return [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }]; };
  await withRelay({}, async ({ word, open }) => {
    const one = await open({ to: 'mixed.test', word: await word() });
    assert.equal((await one.ended)[0], 4003);
    assert.deepEqual(looked, ['mixed.test']);
  }, 'mixed.test', { resolve });
});

test('the relay names in its line only the server’s own hosts', async () => {
  const http = await import('node:http');
  const github = http.createServer((req, res) => res.end('{"login":"me"}'));
  await new Promise((done) => github.listen(0, '127.0.0.1', done));
  const said = [];
  const { log } = console;
  console.log = (...all) => said.push(all.join(' '));
  try {
    await withRelay({ hour: 800 }, async ({ word, open }) => {
      const mine = await word('secret-token');
      for (const to of ['api.anthropic.com', 'private.example', 'other.example']) (await open({ to, word: mine })).socket.close();
      await pause(900);
    }, HOSTS, { env: { OWNER: 'me', TEST_GITHUB: `http://127.0.0.1:${github.address().port}` }, also: ['private.example', 'other.example'] });
  } finally { console.log = log; github.close(); github.closeAllConnections(); }
  assert.deepEqual(said, ['Relay: 1 to api.anthropic.com, 2 to other hosts']); // neither of the two is one of ours
});

test('once the relay is on, it goes to the sites of our own apps too', async (t) => {
  const module = await relayWith(t, '["API.kimi.ai", "api.anthropic.com"]');
  const said = [];
  const { log } = console;
  console.log = (...all) => said.push(all.join(' '));
  try {
    await withRelay({ hour: 800 }, async ({ at, word, open }) => {
      assert.deepEqual(await (await fetch(`http://${at}/relay/`)).json(), { hosts: [...HOSTS.split(','), 'api.kimi.ai'] });
      const anybodys = await word();
      for (const [to, how] of [['api.kimi.ai', null], ['api.anthropic.com', null], ['example.org', 4003]]) {
        const one = await open({ to, word: anybodys });
        assert.equal(one.closed?.[0] ?? null, how, to);
        one.socket.close();
      }
      await pause(900);
    }, HOSTS, { module, also: ['api.kimi.ai'] });
  } finally { console.log = log; }
  // The hosts of the apps are the server's own, as those in `RELAY` are.
  assert.deepEqual(said, ['Relay: 1 to api.kimi.ai, 1 to api.anthropic.com']);
  // Without `RELAY` the apps' sites don't switch it on.
  for (const empty of ['', ' , ']) {
    await withRelay({}, async ({ at, own }) => {
      assert.deepEqual(await (await fetch(`http://${at}/relay/`)).json(), { hosts: [] });
      assert.equal((await fetch(`http://${at}/relay/word`, own)).status, 404);
    }, empty, { module });
  }
});

test('without a list of apps’ sites that can be read, the relay goes to `RELAY` and says so', async (t) => {
  const said = t.mock.method(console, 'error', () => {});
  const before = process.env.RELAY;
  process.env.RELAY = HOSTS;
  t.after(() => { if (before === undefined) delete process.env.RELAY; else process.env.RELAY = before; });
  for (const apps of [null, 'not json', '{"host":"a.example"}', '[1]']) {
    const module = await relayWith(t, apps);
    await withRelay({}, async ({ at }) => assert.deepEqual(await (await fetch(`http://${at}/relay/`)).json(), { hosts: HOSTS.split(',') }, String(apps)), HOSTS, { module });
  }
  assert.equal(said.mock.callCount(), 4);
  assert.match(said.mock.calls[0].arguments[0], /apps\/relay\.json/);
});

test('the server won’t try GitHub out in production', async (t) => {
  const before = { ...process.env };
  t.after(() => { for (const name of ['TEST_GITHUB', 'NODE_ENV']) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name]; });
  Object.assign(process.env, { TEST_GITHUB: 'http://127.0.0.1:1', NODE_ENV: 'production' });
  await assert.rejects(import('../github.js?production'), /TEST_GITHUB/);
  delete process.env.TEST_GITHUB;
  await import('../github.js?production-without');
});

test('there is one drawing of the anchor, teal on white in the icon', () => {
  const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const [sign, icon] = [read('./anchor.svg'), read('./icons/icon.svg')];
  const drawing = '<circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/>';
  for (const svg of [sign, icon]) {
    assert.ok(svg.includes(drawing));
    assert.match(svg, /stroke-width="2" stroke-linecap="round"/);
  }
  assert.match(icon, /fill="#fff"[\s\S]*stroke="#0d9488"/);
});

test('how far it is has a number only where the total is known', () => {
  assert.equal(howFar('Bringing back your files', { done: 40e6, total: 170e6 }), 'Bringing back your files, 40 of 170 MB');
  assert.equal(howFar('Bringing back your files', { done: null, total: null }), 'Bringing back your files');
  assert.equal(howFar('Getting ready', null), 'Getting ready');
  assert.match(waitingFor('files', false), /saved files.*Nothing is lost/);
  assert.doesNotMatch(waitingFor('stop', true), /Nothing is lost/);
});

test('nothing having moved is told later, and forgotten when it moves on', async () => {
  let told = 0;
  const stall = createStall(() => told++, { says: 10, offers: 30 });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  stall.at('one');
  await wait(60);
  assert.deepEqual([stall.level, told], [2, 2]);
  stall.at('two');
  assert.equal(stall.level, 0);
  stall.at(null);
  await wait(60);
  assert.equal(stall.level, 0);
});

test('a copy is offered only where the files and the windows can be read', async () => {
  for (const [at, offered] of [['loadFiles', false], ['setUp', true]]) {
    const { calls, all } = parts();
    const hooks = { say() {}, ready() {}, putCommands: async () => {} };
    let copy;
    const broken = async () => { throw new Error('no'); };
    if (at === 'loadFiles') all.files.loadFiles = broken;
    else all.apps.setUp = broken;
    all.files.workspaces = { download: async () => calls.push('download') };
    await createSequence(all, { ...hooks, fail: (failure) => { copy = failure.copy; } }).start();
    assert.equal(Boolean(copy), offered);
    if (copy) await copy();
    assert.equal(calls.includes('download'), offered);
  }
});

test('the browser’s word for no room counts also inside another error', () => {
  const error = new Error('It couldn’t be read.', { cause: new DOMException('', 'QuotaExceededError') });
  assert.equal(describeFailure({ phase: 'files', error }).title, 'This browser has no room left');
});
