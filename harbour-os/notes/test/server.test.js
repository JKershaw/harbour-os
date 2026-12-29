// node --test test/  — starts the server on a free port with a temporary DATA_DIR.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('saving, renaming, conflicts and outside files', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 5100 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  const post = async (p, body) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(body) })).json();
  const dir = path.join(data, 'notes');
  try {
    const a = await post('save', { name: null, text: 'Milk\n- [ ] one' });
    assert.equal(a.name, 'Milk.md');
    const b = await post('save', { name: null, text: 'Milk' });
    assert.equal(b.name, 'Milk 2.md');
    const c = await post('save', { name: 'Milk 2.md', base: b.hash, text: 'Tea: hot?', fromTitle: 'Milk' });
    assert.equal(c.name, 'Tea hot.md');
    // A late save to the old name follows the rename and makes no copy.
    const d = await post('save', { name: 'Milk 2.md', base: c.hash, text: 'Tea: hot?\nyes', fromTitle: 'Tea: hot?' });
    assert.equal(d.conflict, null);
    fs.writeFileSync(path.join(dir, 'Tea hot.md'), 'Tea from outside');
    const e = await post('save', { name: 'Tea hot.md', base: d.hash, text: 'Tea: hot?\nyes!', fromTitle: 'Tea: hot?' });
    assert.equal(e.conflict, 'Tea from outside (changed elsewhere).md');
    fs.writeFileSync(path.join(dir, 'x y.txt'), 'Other');
    const all = (await (await fetch(`http://127.0.0.1:${port}/api/notes`)).json()).notes.map((n) => n.name).sort();
    assert.deepEqual(all, ['Milk.md', 'Tea from outside (changed elsewhere).md', 'Tea hot.md', 'x y.txt']);
  } finally {
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('while somebody writes, every version that something else writes quickly is kept', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 5100 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  const post = async (p, body) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(body) })).json();
  const dir = path.join(data, 'notes');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let a = await post('save', { name: null, text: 'Busy\nmine' });
    for (let i = 0; i < 4; i++) {
      fs.writeFileSync(path.join(dir, 'Busy.md'), `Busy\nother${i}.`);
      await sleep(450);
      a = await post('save', { name: 'Busy.md', base: a.hash, text: `Busy\nmine ${i}` });
    }
    await sleep(300);
    const texts = fs.readdirSync(dir).filter((n) => !n.startsWith('.')).map((n) => fs.readFileSync(path.join(dir, n), 'utf8'));
    for (let i = 0; i < 4; i++) assert.ok(texts.some((t) => t.includes(`other${i}.`)), `other${i}. is kept`);
    assert.equal(fs.readFileSync(path.join(dir, 'Busy.md'), 'utf8'), 'Busy\nmine 3');
    // Opening and reading never writes: two seconds after the last save, an outside write simply stands.
    await sleep(2300);
    fs.writeFileSync(path.join(dir, 'Busy.md'), 'Busy\nfrom outside, later');
    await sleep(400);
    assert.equal(fs.readFileSync(path.join(dir, 'Busy.md'), 'utf8'), 'Busy\nfrom outside, later');
  } finally {
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('a file that something else is still writing is kept whole, not as it was halfway', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 5900 + Math.floor(Math.random() * 90);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  const post = async (p, body) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(body) })).json();
  const dir = path.join(data, 'notes');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const note = await post('save', { name: null, text: 'Slow\nmine' });
    // Another program empties the file, and fills it in small pieces, for longer than it takes to look twice.
    const file = fs.openSync(path.join(dir, 'Slow.md'), 'w');
    const pieces = ['Slow\n', ...Array.from({ length: 12 }, (_, n) => `line ${n}\n`)];
    const saving = sleep(150).then(() => post('save', { name: 'Slow.md', base: note.hash, text: 'Slow\nmine, and more' }));
    for (const piece of pieces) { fs.writeSync(file, piece); await sleep(20); }
    fs.closeSync(file);
    const saved = await saving;
    await sleep(400);
    assert.equal(fs.readFileSync(path.join(dir, 'Slow.md'), 'utf8'), 'Slow\nmine, and more');
    const others = fs.readdirSync(dir).filter((n) => !n.startsWith('.') && n !== 'Slow.md');
    assert.deepEqual(others, ['Slow (changed elsewhere).md']);
    assert.equal(saved.conflict, others[0]);
    assert.equal(fs.readFileSync(path.join(dir, others[0]), 'utf8'), pieces.join('').replace('Slow', 'Slow (changed elsewhere)'));
  } finally {
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('putting a deleted note back never takes the place of a file written meanwhile', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 5600 + Math.floor(Math.random() * 300);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  const post = async (p, body) => (await fetch(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(body) })).json();
  const dir = path.join(data, 'notes');
  try {
    await post('save', { name: null, text: 'Groceries\n- [ ] milk' });
    await post('delete', { name: 'Groceries.md' });
    const back = await post('restore', { name: 'Groceries.md', text: 'Groceries\n- [ ] milk' });
    assert.equal(back.name, 'Groceries.md');
    assert.equal(back.moved, false);
    await post('delete', { name: 'Groceries.md' });
    fs.writeFileSync(path.join(dir, 'Groceries.md'), 'Groceries from outside');
    const again = await post('restore', { name: 'Groceries.md', text: 'Groceries\n- [ ] milk' });
    assert.equal(again.name, 'Groceries 2.md');
    assert.equal(again.moved, true);
    assert.equal(fs.readFileSync(path.join(dir, 'Groceries.md'), 'utf8'), 'Groceries from outside');
    assert.equal(fs.readFileSync(path.join(dir, 'Groceries 2.md'), 'utf8'), 'Groceries\n- [ ] milk');
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('.')), []);
  } finally {
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test('a file that can’t be opened says why and is never written over; a new note is made once', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 5100 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  const at = `http://127.0.0.1:${port}/api/`;
  const post = async (p, body) => (await fetch(at + p, { method: 'POST', body: JSON.stringify(body) })).json();
  const dir = path.join(data, 'notes');
  try {
    // The second save is sent before the page has heard the first one's answer; then the first arrives once more, late.
    const one = { name: null, base: null, text: 'M', page: 'p', draft: 1, seq: 1 };
    await post('save', one);
    const two = await post('save', { name: null, base: null, text: 'Milk', page: 'p', draft: 1, seq: 2 });
    await post('save', one);
    assert.equal(two.name, 'Milk.md');
    assert.deepEqual(fs.readdirSync(dir), ['Milk.md']);
    assert.equal(fs.readFileSync(path.join(dir, 'Milk.md'), 'utf8'), 'Milk');
    const latin = Buffer.from([66, 228, 114]);
    fs.writeFileSync(path.join(dir, 'Latin.txt'), latin);
    fs.writeFileSync(path.join(dir, 'Huge.txt'), 'x'.repeat(5 * 1024 * 1024));
    for (const [name, why] of [['Latin.txt', /UTF-8/], ['Huge.txt', /larger than 4 MB/]]) {
      const answer = await fetch(`${at}note?name=${name}`);
      assert.equal(answer.status, 422);
      assert.match((await answer.json()).error, why);
    }
    const listed = (await (await fetch(`${at}notes`)).json()).notes.find((n) => n.name === 'Huge.txt');
    assert.equal(listed.text.length, 200);
    // Another program writes such bytes into the open note: they are kept as they are.
    fs.writeFileSync(path.join(dir, 'Milk.md'), latin);
    const saved = await post('save', { name: 'Milk.md', base: two.hash, text: 'Milk!', fromTitle: 'Milk', page: 'p', draft: 1, seq: 3 });
    assert.ok(saved.conflict);
    assert.deepEqual(fs.readFileSync(path.join(dir, saved.conflict)), latin);
  } finally {
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
});
