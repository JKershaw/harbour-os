// The server and what it keeps, tried for real in a folder of its own.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'sheep-'));
const port = 4611;
const at = (path) => `http://localhost:${port}${path}`;
let server;

const start = (env = {}) => spawn(process.execPath, ['server.js'], { cwd: folder, env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
const post = (path, value, type = 'application/json') => fetch(at(path), { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(value) });

before(async () => {
  for (const one of ['package.json', 'server.js', 'keeper.js', 'icon.svg', 'public']) cpSync(join(root, one), join(folder, one), { recursive: true });
  server = start();
  await new Promise((done) => server.stdout.once('data', done));
});
after(() => {
  server.kill();
  rmSync(folder, { recursive: true, force: true });
});

test('gives the page, and nothing outside it', async () => {
  const page = await fetch(at('/'));
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal((await fetch(at('/icon.svg'))).headers.get('content-type'), 'image/svg+xml');
  for (const path of ['/server.js', '/..%2fserver.js', '/%2e%2e%2fpackage.json', '/game', '/nothing']) assert.equal((await fetch(at(path))).status, 404, path);
  assert.equal((await fetch(at('/%'))).status, 400);
});

test('begins without any files, and keeps a day in a file in its own folder', async () => {
  assert.equal(existsSync(join(folder, 'best-days.json')), false);
  const answer = await (await post('/api/best', { mode: 'whistle', field: 'first-field', letters: 'abc', dog: 'corgi', seconds: 12.34, on: '2026-12-23' })).json();
  assert.equal(answer.place, 1);
  const file = JSON.parse(readFileSync(join(folder, 'best-days.json'), 'utf8'));
  assert.deepEqual(file.whistle['first-field'], [{ letters: 'ABC', dog: 'corgi', seconds: 12.3, on: '2026-12-23' }]);
});

test('refuses what is not a day', async () => {
  for (const wrong of [null, {}, { mode: 'whistle', field: 'first-field', letters: 'ab', dog: 'corgi', seconds: 1 }, { mode: 'fly', field: 'first-field', letters: 'abc', dog: 'corgi', seconds: 1 }]) assert.equal((await post('/api/best', wrong)).status, 400);
  assert.equal((await post('/api/best', {}, 'text/plain')).status, 415);
});

test('remembers only what is changed, and the furthest field never goes back', async () => {
  await post('/api/remember', { reached: 3, dog: 'kelpie' });
  const now = await (await post('/api/remember', { reached: 1, sound: false })).json();
  assert.deepEqual([now.reached, now.dog, now.sound], [3, 'kelpie', false]);
});

test('a broken file is put aside, not written over', async () => {
  writeFileSync(join(folder, 'best-days.json'), '{"whistle": {');
  const now = await (await fetch(at('/api/kept'))).json();
  assert.deepEqual(now.best, { whistle: {}, lead: {} });
  assert.equal(readFileSync(join(folder, 'best-days.json.broken'), 'utf8'), '{"whistle": {');
});

test('a port that is taken is said in words, with an exit code', async () => {
  const second = start();
  let said = '';
  second.stderr.on('data', (text) => { said += text; });
  const code = await new Promise((done) => second.once('close', done));
  assert.equal(code, 1);
  assert.match(said, /Port 4611 is already in use/);
});
