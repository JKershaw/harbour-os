// The program that works on an app's folder, run by ordinary Node on ordinary files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { program } from '../work.js';

let root;
const at = (...parts) => path.join(root, 'apps', ...parts);
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-folder-')); fs.writeFileSync(path.join(root, 'work.cjs'), program); });
afterEach(() => fs.rmSync(root, { recursive: true }));

function work(job) {
  const answer = path.join(root, 'answer.json');
  execFileSync(process.execPath, [path.join(root, 'work.cjs')], { env: { ...process.env, HARBOUR_APPS_JOB: encodeURIComponent(JSON.stringify({ ...job, answer })) } });
  return JSON.parse(fs.readFileSync(answer, 'utf8'));
}
function put(folder, files) {
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(at(folder, name)), { recursive: true }); fs.writeFileSync(at(folder, name), text); }
}
/** Everything in a folder, but not our own two files. */
function all(folder) {
  const found = {};
  for (const one of fs.existsSync(at(folder)) ? fs.readdirSync(at(folder), { recursive: true }) : []) if (!one.startsWith('.harbour-app') && !fs.lstatSync(at(folder, one)).isDirectory()) found[one] = fs.readFileSync(at(folder, one), 'utf8');
  return found;
}
const swap = (more = {}) => work({ kind: 'swap', from: at('.installing-a'), to: at('a'), old: at('.old-a'), ...more });

test('an update replaces the code and leaves the data, wherever that is', () => {
  put('.installing-a', { 'package.json': '1', 'node_modules/x/i.js': '1', 'node_modules/x/lib/old.js': '1', 'node_modules/y/i.js': '1' });
  fs.symlinkSync('../x/i.js', at('.installing-a/node_modules/link'));
  assert.ok(swap().done);
  put('a', { 'notes/one.md': 'mine', 'node_modules/x/data.db': 'mine', 'new.txt': 'mine' });
  put('.installing-a', { 'package.json': '2', 'node_modules/x/i.js': '2', 'node_modules/z/i.js': '2', 'new.txt': '2' });
  assert.ok(swap().done);
  assert.deepEqual(all('a'), { 'package.json': '2', 'node_modules/x/i.js': '2', 'node_modules/z/i.js': '2', 'notes/one.md': 'mine', 'node_modules/x/data.db': 'mine', 'new.txt': 'mine' });
  assert.deepEqual(fs.readdirSync(at()), ['a']);
  assert.deepEqual(work({ kind: 'size', folder: at('a') }).done.data, 12);

  assert.deepEqual(work({ kind: 'remove', folder: at('a'), data: false, old: at('.old-a') }).done, { left: [] });
  assert.deepEqual(all('a'), { 'notes/one.md': 'mine', 'node_modules/x/data.db': 'mine', 'new.txt': 'mine' });
  assert.deepEqual(work({ kind: 'remove', folder: at('a'), data: true, old: at('.old-a') }).done, { left: [] });
});

test('without data, uninstalling leaves nothing', () => {
  put('.installing-a', { 'package.json': '1', 'b/c/d.js': '1' });
  swap();
  assert.deepEqual(work({ kind: 'remove', folder: at('a'), data: false, old: at('.old-a') }).done, { left: [] });
  assert.deepEqual(fs.readdirSync(at()), []);
});

test('an update that fails halfway puts the old version back', () => {
  put('.installing-a', { 'package.json': '1', 'src/i.js': '1' });
  swap();
  put('a', { data: 'mine' });
  // A folder where the data has a file: it can't be put in place.
  put('.installing-a', { 'package.json': '2', 'data/x.js': '2', 'src/i.js': '2' });
  assert.ok(swap().failed);
  assert.deepEqual(all('a'), { 'package.json': '1', 'src/i.js': '1', data: 'mine' });
});

test('what a closed tab interrupted is put right', () => {
  put('.installing-a', { 'package.json': '1', 'src/i.js': '1' });
  swap();
  put('a', { data: 'mine' });
  // As if it had stopped after the old code was put aside and half of the new was in place.
  fs.mkdirSync(at('.old-a/src'), { recursive: true });
  fs.renameSync(at('a/package.json'), at('.old-a/package.json'));
  fs.renameSync(at('a/src/i.js'), at('.old-a/src/i.js'));
  put('.old-a', { '.new.txt': 'package.json\nlib/n.js\n' });
  put('a', { 'package.json': '2', 'lib/n.js': '2' });
  put('.installing-b', { x: '' });
  put('.dropped', { x: '' });
  assert.ok(work({ kind: 'tidy', apps: at() }).done);
  assert.deepEqual(all('a'), { 'package.json': '1', 'src/i.js': '1', data: 'mine' });
  assert.deepEqual(fs.readdirSync(at()), ['a']);
});

test('an app installed from its own folder keeps the files that the person wrote', () => {
  put('a', { 'package.json': '1', 'server.js': 'mine' });
  put('.installing-a', { 'package.json': '1', 'server.js': 'mine', 'node_modules/x/i.js': '1' });
  assert.ok(swap({ own: true }).done);
  assert.deepEqual(work({ kind: 'remove', folder: at('a'), data: false, old: at('.old-a') }).done, { left: [] });
  assert.deepEqual(all('a'), { 'package.json': '1', 'server.js': 'mine' });
});

test('examples are written once', () => {
  put('a', { 'slides/mine.md': 'mine' });
  assert.deepEqual(work({ kind: 'data', folder: at('a'), examples: { 'slides/example.md': 'x', 'one.json': 'x' }, makes: 'notes' }).done, { makes: false });
  assert.deepEqual(all('a'), { 'slides/mine.md': 'mine', 'one.json': 'x' });
});
