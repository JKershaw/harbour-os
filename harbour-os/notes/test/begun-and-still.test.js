// A file is left alone until it hasn't changed for a second, and only an empty note begun here goes by itself.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withServer(fn) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 6100 + Math.floor(Math.random() * 400);
  let server;
  const start = async () => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
    await new Promise((r) => server.stdout.once('data', r));
  };
  const stop = async () => { const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; };
  const post = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(body), headers: { connection: 'close' } }); return { status: r.status, ...(await r.json()) }; };
  const list = async () => (await (await fetch(`http://127.0.0.1:${port}/api/notes`, { headers: { connection: 'close' } })).json()).notes.map((n) => n.name).sort();
  const dir = path.join(data, 'notes');
  const read = (n) => fs.readFileSync(path.join(dir, n), 'utf8');
  const put = (n, t) => fs.writeFileSync(path.join(dir, n), t);
  await start();
  try { await fn({ post, list, read, put, dir, restart: async () => { await stop(); await start(); } }); } finally { await stop(); fs.rmSync(data, { recursive: true, force: true }); }
}
const go = (post, name) => post('delete', { name, empty: true });

test('an empty note goes by itself only if it was begun here', () => withServer(async ({ post, list, put, restart }) => {
  put('theirs.md', '');
  await sleep(1100);
  assert.equal((await go(post, 'theirs.md')).kept, true);
  const a = await post('save', { name: null, text: 'Draft' });
  const b = await post('save', { name: a.name, base: a.hash, text: '', fromTitle: 'Draft' });
  await restart();
  await sleep(1100); // After a restart, a file just written counts as anybody's.
  assert.equal((await go(post, b.name)).deleted, true); // Still known as begun here after a restart.
  assert.deepEqual(await list(), ['theirs.md']);
  // Deleted and put back, it is still one that was begun here; a namesake put there by something else is not.
  const c = await post('save', { name: null, text: 'Mine' });
  await post('delete', { name: c.name });
  const back = await post('restore', { name: c.name, text: '' });
  assert.equal((await go(post, back.name)).deleted, true);
  put(back.name, '');
  await sleep(1100);
  assert.equal((await go(post, back.name)).kept, true);
}));

test('a file that changed less than a second ago is neither written over nor deleted', () => withServer(async ({ post, read, put }) => {
  const a = await post('save', { name: null, text: 'List' });
  put(a.name, 'List\nhalf');
  assert.equal((await post('delete', { name: a.name })).status, 423);
  const started = Date.now();
  const saved = post('save', { name: a.name, base: a.hash, text: 'List\nmine', fromTitle: 'List' });
  await sleep(600);
  assert.equal(read(a.name), 'List\nhalf');
  put(a.name, 'List\nhalf and whole'); // A pause of 0.6 s was not the end.
  const answer = await saved;
  assert.ok(Date.now() - started >= 1500);
  assert.ok(answer.status === 200 || answer.status === 423);
}));

test('a save gives up while the other goes on writing, but one sent while leaving waits', (t) => withServer(async ({ post, list, read, put }) => {
  const a = await post('save', { name: null, text: 'Log' });
  let whole = 'Log';
  const more = () => put(a.name, (whole += '\nmore'));
  more();
  const writer = setInterval(more, 300);
  t.after(() => clearInterval(writer));
  const wish = { name: a.name, base: a.hash, text: 'Log\nmine', fromTitle: 'Log' };
  const normal = await post('save', wish);
  assert.equal(normal.status, 423);
  assert.match(normal.error, /still writing/);
  const leaving = post('save', { ...wish, leaving: true });
  await sleep(2500);
  assert.equal(read(a.name), whole);
  clearInterval(writer);
  assert.equal((await leaving).status, 200);
  assert.equal(read(a.name), 'Log\nmine');
  const other = (await list()).find((n) => n.includes('changed elsewhere'));
  assert.equal(read(other), whole.replace('Log', 'Log (changed elsewhere)'));
}));

test('what is written right after a save is waited for past the two seconds, and both are kept', () => withServer(async ({ post, list, read, put }) => {
  const a = await post('save', { name: null, text: 'Plan' });
  let whole = 'Plan';
  for (let i = 0; i < 8; i++) { put(a.name, (whole += `\n${i}`)); await sleep(400); }
  assert.equal(read(a.name), whole);
  await sleep(1300);
  assert.equal(read(a.name), 'Plan');
  assert.equal(read((await list()).find((n) => n.includes('changed elsewhere'))), whole.replace('Plan', 'Plan (changed elsewhere)'));
}));

test('a save held for a page that was left is written before the reloaded page’s, and neither is lost', () => withServer(async ({ post, list, read, put }) => {
  const a = await post('save', { name: null, text: 'Ty', page: 'old' });
  put(a.name, 'Ty\nother');
  const loaded = (await post('save', { name: null, text: 'x' })) && require('node:crypto').createHash('sha1').update('Ty\nother').digest('hex');
  const held = post('save', { name: a.name, base: a.hash, text: 'Ty held', fromTitle: 'Ty', page: 'old', leaving: true });
  await sleep(500);
  const later = post('save', { name: a.name, base: loaded, text: 'Ty!\nother', fromTitle: 'Ty', page: 'new' });
  await Promise.all([held, later]);
  const texts = (await list()).map(read).join('\n---\n');
  assert.match(texts, /Ty held/);
  assert.match(texts, /Ty!\nother/);
  assert.match(texts, /changed elsewhere[^\n]*\nother/);
}));
