// node --test test/*.test.js — line 3: a save sent by a closing page carries only what changed, however long the note is.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { splicesOf, sumOf } = require('../public/history.js');

const apply = (base, splices) => {
  let text = '', from = 0;
  for (const [at, gone, come] of splices) { text += base.slice(from, at) + come; from = at + gone; }
  return text + base.slice(from);
};
const long = Array.from({ length: 4000 }, (_, i) => `- [${i % 100 ? ' ' : 'x'}] line ${i} é 🍎 words`).join('\n');

test('the splices give the new text exactly, and are as small as what changed', () => {
  const cases = [
    ['', 'a'], ['a', ''], ['a\nb', 'a\nb\n'], ['a\r\nb\r\n', 'a\r\nbc\r\n'], ['🍎', '🍏'], ['x'.repeat(1e5), `END${'x'.repeat(1e5)}`],
    [long, long.split('\n').filter((l) => !l.startsWith('- [x]')).join('\n')], // Take away the ticked ones.
    [long, long.replace('line 1 ', 'line one ').replace('line 3900 ', 'line last ')], // Two places far apart.
  ];
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const some = () => Array.from({ length: random(12) }, () => ['a', 'b', '\n', '\r', '🍎', ' '][random(6)]).join('');
  for (let i = 0; i < 2000; i++) cases.push([some() + some(), some() + some()]);
  for (const [from, to] of cases) {
    const splices = splicesOf(from, to);
    assert.equal(apply(from, JSON.parse(JSON.stringify(splices))), to);
    if (from.length > 1e4) assert.ok(JSON.stringify(splices).length < 2000, 'small');
  }
  // Half a letter is U+FFFD once it is in a file.
  assert.equal(sumOf('a\ud800b'), sumOf('a�b'));
  assert.notEqual(sumOf('🍎'), sumOf('🍏'));
});

test('the server makes the text whole again, keeps what another wrote, and refuses what it can’t place', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 6500 + Math.floor(Math.random() * 400);
  let server;
  const start = async () => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
    await new Promise((r) => server.stdout.once('data', r));
  };
  const stop = async () => { const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; };
  await start();
  t.after(async () => { await stop(); fs.rmSync(data, { recursive: true, force: true }); });
  const call = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}/api/${p}`, body && { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const file = path.join(data, 'notes', 'Long.md');
  const read = () => fs.readFileSync(file, 'utf8');
  const wait = () => new Promise((r) => setTimeout(r, 2300)); // Past the two seconds in which the server keeps watch.
  const parting = (base, text) => ({ name: 'Long.md', base: base.hash, leaving: true, patch: { of: sumOf(base.text), splices: splicesOf(base.text, text) } });
  const first = `Long\r\n${long}`;
  fs.writeFileSync(file, first);
  await wait();
  let had = await call('note?name=Long.md');
  const mine = first.replace('line 5 ', 'line five ');
  assert.equal((await call('save', parting(had, mine))).status, 200);
  assert.equal(read(), mine);
  // Written elsewhere since the page read it: both stay.
  await wait();
  had = await call('note?name=Long.md');
  fs.writeFileSync(file, 'Long\ntheirs');
  await wait();
  const answer = await call('save', parting(had, mine.replace('line 6 ', 'line six ')));
  assert.equal(answer.conflict, 'Long (changed elsewhere).md');
  assert.match(read(), /line six /);
  // After a restart the file itself is still known; a text that is gone is refused and nothing is written.
  await wait();
  had = await call('note?name=Long.md');
  await stop(); await start();
  assert.equal((await call('save', parting(had, `${had.text}\nlast`))).status, 200);
  assert.ok(read().endsWith('\nlast'));
  const before = read();
  assert.equal((await call('save', parting({ hash: 'x', text: 'never seen' }, 'never seen!'))).status, 409);
  assert.equal(read(), before);
});

test('a save sent again, also after a restart, neither goes over what was written since nor makes a copy', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 6900 + Math.floor(Math.random() * 400);
  let server;
  const start = async () => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
    await new Promise((r) => server.stdout.once('data', r));
  };
  const stop = async () => { const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; };
  await start();
  t.after(async () => { await stop(); fs.rmSync(data, { recursive: true, force: true }); });
  const call = async (p, body) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, body && { method: 'POST', body: JSON.stringify(body) })).json();
  const files = () => fs.readdirSync(path.join(data, 'notes')).filter((n) => !n.startsWith('.'));
  const read = (name) => fs.readFileSync(path.join(data, 'notes', name), 'utf8');
  const wait = () => new Promise((r) => setTimeout(r, 1200));
  const home = (await call('state')).id;
  assert.ok(home);
  const first = { name: null, base: null, text: 'New\none', page: 'p', draft: 1, seq: 1 };
  const had = await call('save', first);
  await wait(); await stop(); await start();
  assert.equal((await call('state')).id, home);
  // Heard already: what somebody else wrote since stays, and nothing is added.
  fs.writeFileSync(path.join(data, 'notes', had.name), 'New\ntheirs');
  await wait();
  await call('save', first);
  assert.deepEqual(files(), ['New.md']);
  assert.equal(read('New.md'), 'New\ntheirs');
  // Typed on and never heard: it is written, and theirs is kept beside it.
  const answer = await call('save', { ...first, text: 'New\none two', seq: 2 });
  assert.equal(read('New.md'), 'New\none two');
  assert.equal(read(answer.conflict), 'New (changed elsewhere)\ntheirs');
  // Typed on where nobody else wrote: the same note, also with another title, and no copy.
  await wait(); await stop(); await start();
  await call('save', { ...first, text: 'Renamed\none two three', seq: 3 });
  assert.deepEqual(files().sort(), [answer.conflict, 'Renamed.md'].sort());
});
