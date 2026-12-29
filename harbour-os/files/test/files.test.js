// Quick tests, in plain Node, of what can be decided without a browser.

import { words } from '../words.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSaver } from '../saver.js';
import { cut, leaves, pieces, watchBlobs } from '../pieces.js';
import { createZip, openZip } from '../zip.js';
import { whatIs } from '../kinds.js';
import { badName, freeName, full, inOrder, size } from '../paths.js';
import { clean } from '../carry.js';
import { hasKey } from '../keys.js';

const settle = () => new Promise((done) => setImmediate(done));
function pretend(write) {
  let time = 0; let jobs = [];
  const clock = {
    saves: [], states: [],
    async go(ms) {
      const end = time + ms;
      for (;;) {
        await settle();
        const next = jobs.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        time = Math.max(time, next.at); jobs = jobs.filter((one) => one !== next); next.fn();
      }
      time = end; await settle();
    },
  };
  clock.saver = createSaver({ now: () => time, later: (fn, ms) => { const one = { at: time + ms, fn }; jobs.push(one); return () => { jobs = jobs.filter((x) => x !== one); }; },
    write: async () => { clock.saves.push(time); return write?.(clock, time); }, tell: () => clock.states.push(clock.saver.state().saved), why: (error) => error.message });
  clock.sleep = (ms) => new Promise((done) => jobs.push({ at: time + ms, fn: done }));
  return clock;
}

test('saves 2 seconds after the last change, and not before it was told to begin', async () => {
  const c = pretend();
  c.saver.touch(); await c.go(60000);
  assert.deepEqual(c.saves, []);
  assert.equal(c.saver.state().saved, 'saved');
  c.saver.start(); await c.go(1000);
  assert.deepEqual(c.saves, [60000]);
  c.saver.touch(); assert.equal(c.saver.state().saved, 'saving'); await c.go(200); c.saver.touch(); await c.go(90);
  assert.equal(c.saves.length, 1); await c.go(20);
  assert.equal(c.saves[1], 61000 + 300);
  assert.equal(c.saver.state().saved, 'saved');
});
test('steady writing is saved every time, within a second', async () => {
  const c = pretend((clock) => clock.sleep(40)); c.saver.start(); await c.go(1000);
  for (let i = 0; i < 200; i++) { c.saver.touch(); await c.go(50); }
  assert.ok(c.saves.length > 20 && c.saves.every((n, i) => i < 2 || n - c.saves[i - 1] <= 1000), String(c.saves));
});
test('after a long save the next one waits ten times as long, also while somebody goes on writing', async () => {
  const c = pretend((clock) => clock.sleep(400)); c.saver.start(); await c.go(400);
  for (let i = 0; i < 120; i++) { c.saver.touch(); await c.go(50); }
  assert.deepEqual(c.saves, [0, 4400]);
});
test('hidden during a save: what came meanwhile goes at once', async () => {
  const c = pretend((clock) => clock.sleep(1000)); c.saver.start(); await c.go(500); c.saver.touch(); c.saver.hurry(); await c.go(600);
  assert.equal(c.saves.length, 2); assert.equal(c.saves[1] - c.saves[0], 1000);
});
test('a slow save every 15 seconds at most while something never stops', async () => {
  const c = pretend((clock) => clock.sleep(3000)); c.saver.start(); await c.go(3000);
  for (let i = 0; i < 200; i++) { c.saver.touch(); await c.go(500); }
  const whole = c.saves; assert.ok(whole.length >= 4 && whole.every((n, i) => !i || (n - whole[i - 1] >= 18000 && n - whole[i - 1] <= 18600)), String(whole));
});
test('a change during a save causes another one', async () => {
  const c = pretend((clock) => clock.sleep(1000)); c.saver.start(); await c.go(500);
  c.saver.touch(); await c.go(600);
  assert.equal(c.saver.state().saved, 'saving'); await c.go(12000);
  assert.equal(c.saves.length, 2); assert.equal(c.saver.state().saved, 'saved');
});
test('a save that fails says why, tries again, and save() fails', async () => {
  let bad = true;
  const c = pretend(() => { if (bad) throw new Error('disk full'); }); c.saver.start().catch(() => {}); await c.go(10);
  assert.deepEqual([c.saver.state().saved, c.saver.state().why], ['not saved', 'disk full']);
  await assert.rejects(c.saver.save(), /disk full/);
  bad = false; await c.go(16000);
  assert.equal(c.saver.state().saved, 'saved');
});

const noise = (size, seed = 1) => { const out = new Uint8Array(size); let x = seed; for (let i = 0; i < size; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; out[i] = x; } return out; };
const whole = async (list) => Buffer.concat(await Promise.all(list.map(async (one) => Buffer.from(await one.blob().arrayBuffer()))));

test('pieces are together the same bytes, and a byte at the front changes one of them', async () => {
  const bytes = noise(30e6);
  const one = await pieces(new Blob([bytes]));
  assert.ok((await whole(one)).equals(Buffer.from(bytes)));
  const two = await pieces(new Blob([new Uint8Array([7]), bytes]));
  const keys = new Set(one.map((p) => p.key));
  assert.ok(two.filter((p) => !keys.has(p.key)).length <= 2);
  assert.ok(one.every((p) => p.size <= 4 << 20));
  assert.equal(cut(new Uint8Array(10), 0, true), 10);
  assert.deepEqual(await pieces(new Blob([])), []);
});
test('parts of a Blob that were seen before are not read again', async () => {
  const scope = { Blob }; watchBlobs(scope);
  const big = new scope.Blob([noise(5e6)]); const other = new scope.Blob([noise(3e6, 9)]);
  const first = await pieces(new scope.Blob(['héad', new Uint8Array(3), big, other]));
  let read = 0; const slice = big.slice.bind(big); big.slice = (...a) => { read++; return slice(...a); };
  const lump = new scope.Blob([new Uint8Array(500), new scope.Blob([big, other])]);
  assert.equal(leaves(lump).length, 3);
  const next = await pieces(lump);
  assert.equal(read, 0);
  assert.equal(next.filter((p) => first.some((q) => q.key === p.key)).length, first.length - 1);
  assert.equal(next.reduce((sum, p) => sum + p.size, 0), lump.size);
});

test('a .zip can be opened by the real unzip, with links and marks, and read back', async () => {
  const zip = createZip();
  const files = [{ name: 'a/run.sh', bytes: Buffer.from('#!/bin/sh\necho hi\n'.repeat(9)), run: true }, { name: 'a/é 雪.bin', bytes: noise(70000) }, { name: 'empty', bytes: new Uint8Array() }, { name: 'a/link', link: 'run.sh' }, { name: 'nothing', folder: true }];
  await Promise.all(files.map((one) => zip.add(one)));
  const blob = zip.end();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'files-zip-'));
  fs.writeFileSync(`${dir}/x.zip`, Buffer.from(await blob.arrayBuffer()));
  execFileSync('unzip', ['-q', 'x.zip'], { cwd: dir });
  assert.equal(fs.readlinkSync(`${dir}/a/link`), 'run.sh');
  assert.ok(fs.statSync(`${dir}/a/run.sh`).mode & 0o100);
  assert.ok(fs.readFileSync(`${dir}/a/é 雪.bin`).equals(Buffer.from(files[1].bytes)));
  fs.rmSync(dir, { recursive: true });
  const back = await openZip(blob);
  for (const one of back.files) { const was = files.find((f) => f.name === one.name); assert.equal(one.folder, !!was.folder); if (was.bytes) assert.ok(Buffer.from(await back.read(one)).equals(Buffer.from(was.bytes))); }
  const bad = Buffer.from(await blob.arrayBuffer()); bad[bad.length >> 1] ^= 255; // in the middle of the largest
  const broken = await openZip(new Blob([bad]));
  await assert.rejects(broken.read(broken.files.find((one) => one.size === 70000)), /damaged/);
  await assert.rejects(openZip(new Blob(['no'])), /isn't a \.zip/);
});
test('a .zip with 70,000 files', async () => {
  const zip = createZip();
  for (let i = 0; i < 70000; i++) await zip.add({ name: `f${i}`, bytes: new Uint8Array([i]) });
  const back = await openZip(zip.end());
  assert.equal(back.files.length, 70000);
  assert.deepEqual([...await back.read(back.files[69999])], [69999 & 255]);
});

test('what a file is', () => {
  const of = (name, bytes) => whatIs(name, Uint8Array.from(typeof bytes === 'string' ? Buffer.from(bytes) : bytes));
  assert.equal(of('a.txt', 'héllo').kind, 'text');
  assert.equal(of('empty', '').kind, 'text');
  assert.equal(of('x', [0x89, 0x50, 0x4e, 0x47, 0, 0]).type, 'image/png');
  assert.equal(of('x.svg', '<svg xmlns="x"/>').kind, 'picture');
  assert.equal(of('x.zip', 'PK\x03\x04\0').about, 'A zip archive');
  assert.equal(of('x', [0xc3, 0x28]).kind, 'other');
});
test('paths and names', () => {
  assert.equal(full('a/../b.txt'), '/home/me/b.txt'); assert.equal(full('~/x'), '/home/me/x'); assert.equal(full(''), '/home/me');
  assert.throws(() => full('/tmp/x'), { code: 'bad_input' }); assert.throws(() => full('../you/x'), { code: 'bad_input' });
  assert.equal(freeName('a.png', new Set(['a.png', 'a 2.png'])), 'a 3.png'); assert.equal(freeName('.env', new Set(['.env'])), '.env 2');
  assert.ok(badName('a/b') && badName(' ') && !badName('.env'));
  assert.deepEqual(inOrder([{ name: 'b10' }, { name: 'b2' }, { name: 'z', folder: true }].map((o) => ({ folder: false, ...o }))).map((o) => o.name), ['z', 'b2', 'b10']);
  assert.deepEqual([size(1), size(1500), size(66e6)], ['1 byte', '1.5 KB', '66 MB']);
});
test('what comes from a file is allowed nothing', () => {
  const { apps } = clean({ apps: [{ id: 'a', allowed: [{ id: 'github' }], settings: { KEY: { secret: true }, PLACE: 'x' } }, null] });
  assert.deepEqual(apps, [{ id: 'a', allowed: [], settings: { PLACE: 'x' } }]);
  assert.deepEqual(clean(null).values, {});
});

test('a key is known by how it begins, also where Permissions keeps none', () => {
  const tail = 'abcDEF0123456789abcDEF0123456789';
  const has = (text) => hasKey(new TextEncoder().encode(text));
  for (const begin of ['sk-ant-api03-', 'sk-or-v1-', 'sk-proj-', 'sk-kimi-', 'sk-', 'AIza', 'ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_', 'github_pat_']) {
    assert.ok(has(`KEY=${begin}${tail}`), begin);
    assert.ok(has(`{"said":"\\n${begin}${tail}"}`), `${begin} in JSON`);
  }
  assert.ok(has(`${'x '.repeat(5e5 - 4)}sk-ant-${tail}`), 'across two pieces');
  assert.ok(!has('.sk-circle-fading-dot-animation {} task-ant-abcdefghijklmnopqrstuvwx it starts with sk-ant- or ghp_'));
});

test('a save that is under way is called saving also while saving is being stopped, and packages don\'t put off what comes next', async () => {
  let time = 0;
  let planned = null;
  let finish;
  const answers = [];
  const saver = createSaver({ write: () => new Promise((done) => { finish = () => done(answers.shift()); }), tell() {}, why: String, now: () => time, later: (fn, ms) => { planned = { fn, ms }; return () => { planned = null; }; } });
  const first = saver.start();
  // 40 seconds, of which 39.99 were packages
  answers.push({ aside: 39990, later: null });
  time = 40000; saver.touch(); finish(); await first;
  assert.equal(planned.ms, 300);
  // packages that have to wait come by themselves, and it isn't called saved meanwhile
  answers.push({ later: 5000 });
  planned.fn(); finish(); await new Promise((done) => setImmediate(done));
  assert.deepEqual([planned.ms, saver.state().saved], [5000, 'saving']);
  answers.push({});
  planned.fn();
  const stopping = saver.stop();
  assert.equal(saver.state().saved, 'saving');
  finish(); await stopping;
  assert.equal(saver.state().saved, 'saved');
});

test('the words: the first that fits, how far, and saved in this browser only when it is', () => {
  const now = new Date(2026, 11, 29, 12, 0).getTime();
  const at = now - 60000;
  const say = (more, about = {}) => words({ saved: 'saved', why: null, at, typed: [], waits: [], progress: null, own: { safe: true, at }, ...more }, { packages: false, unkept: false, appName: () => 'Canon', now, ...about });
  assert.match(say({}, { unopened: true }).sentence, /closing this tab loses nothing/);
  const waits = [{ folder: '/home/me/apps/c/node_modules', app: 'c', bytes: 100e6 }, { folder: '/home/me/shop/node_modules', app: null, bytes: 19e6 }];
  assert.deepEqual(say({}), { mark: 'saved', sentence: 'Saved in this browser, on this computer. To go on somewhere else, take a copy with you. You can close this tab. The last save was today at 11:59.' });
  assert.equal(say({ saved: 'without packages', waits }).sentence, 'Everything of your own is saved. Not saved are the packages of Canon and shop, 119 MB. They are fetched again when they are needed. You can close this tab. The last save was today at 11:59.');
  assert.equal(say({ saved: 'saving', progress: { doing: 'saving packages', done: 40e6, total: 75e6 } }, { packages: true }).mark, 'saving, 40 of 75 MB');
  assert.equal(say({ saved: 'saving', progress: { doing: 'reading your files', done: null, total: null } }).mark, 'saving, reading your files');
  assert.match(say({ saved: 'saving' }, { packages: true }).sentence, /^Saving\. Everything of your own is saved already, and only packages are still on their way\./);
  assert.match(say({ saved: 'saving', own: { safe: false, at } }).sentence, /^Saving\. Not everything of your own is saved yet: what changed since today at 11:59 isn't\./);
  assert.match(say({ saved: 'saving', at: null, own: { safe: false, at: null } }).sentence, /Nothing of your own has been saved yet\./);
  for (const saved of ['saving', 'without packages', 'not saved']) assert.doesNotMatch(say({ saved }).sentence, /Saved in this browser/);
  assert.equal(say({ saved: 'saving', typed: ['/home/me/a.txt', '/home/me/b.txt'] }).mark, '2 files to save');
  assert.equal(say({ saved: 'not saved', why: 'No disk', typed: ['/home/me/a.txt'] }).mark, 'not saved');
});
