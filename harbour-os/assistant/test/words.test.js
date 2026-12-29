// Built from canon/harbour-os/controls/assistant.md: the lines, and waiting for the person.
import test from 'node:test';
import assert from 'node:assert/strict';
import { describe as say } from '../words.js';
import { createAct } from '../act.js';
import { standinOs } from './standin/os.js';

const names = { window: () => 'Settings', program: () => 'Hello', app: () => 'Hello', handle: () => ({ name: 'Allow', where: 'Settings' }) };
const line = (...a) => say(a[0], a[1], a[2], names, a[3]).text;

test('a line says it in the words on the screen, also when it hasn’t happened', () => {
  assert.equal(line('use', { handle: 'h7' }, { ok: true }), 'Pressed Allow in Settings');
  assert.equal(line('use', { handle: 'h7' }, { ok: false }), 'Couldn’t press Allow in Settings');
  assert.equal(line('read_file', { path: '/home/me/nothing.txt' }, { ok: false }), 'Couldn’t read nothing.txt');
  assert.equal(line('install', { source: 'npm:json-server' }, null, true), 'Installing json-server, waiting for you');
  assert.equal(line('wait', { program: 'p', for: 'page' }, { ok: true, happened: false }), 'Waited for Hello’s page, which hasn’t happened');
  assert.equal(line('run', { command: 'npm test', seconds: 20 }, { ok: true, ended: true, exit: 1 }), 'Ran “npm test”, which failed (code 1)');
  assert.equal(line('press', { window: 'w', key: 'Enter' }, null), 'Pressing Enter in Settings');
  assert.equal(line('open', { app: 'hello' }, { ok: false, code: 'failed', stopped: true }), 'Opening Hello, stopped before it answered');
  for (const name of ['status', 'list', 'look', 'find', 'read_terminal', 'open', 'close', 'arrange', 'view', 'reload', 'stop', 'start_again', 'type', 'write_file', 'delete_file', 'uninstall', 'change', 'nonsense']) {
    assert.doesNotMatch(line(name, {}, { ok: true }), /undefined|null|\[object/, name);
  }
});

test('it waits with a question, and asks again how an installation went', async () => {
  globalThis.window = {};
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  for (const allow of [true, false]) {
    const os = standinOs();
    const asking = [];
    const act = createAct(os, { onAsking: (a) => asking.push(a) });
    const promise = act('install', { source: `npm:x${allow}` }, { signal: new AbortController().signal });
    setTimeout(() => os.answer(allow), 500);
    const answer = await promise;
    assert.equal(answer.ok, allow);
    assert.deepEqual(asking, [true, false]);
    assert.equal(os.log.length, 2);
    assert.deepEqual(os.log[0].from, { by: 'assistant', name: 'Assistant', mayAnswer: false, onStop: undefined });
  }
  const os = standinOs();
  const act = createAct(os);
  assert.equal((await act('answer', {}, { signal: new AbortController().signal })).code, 'not_allowed');
  assert.equal((await act('close', { window: 'w9' }, { signal: new AbortController().signal })).code, 'not_allowed');
  const stop = new AbortController();
  const waiting = act('install', { source: 'npm:y' }, { signal: stop.signal });
  setTimeout(() => stop.abort(), 400);
  assert.equal((await waiting).code, 'waiting');
});

test('about, a search in a window and the list of AIs are said as what they are', () => {
  assert.equal(line('about', {}, { ok: true }), 'Read about this computer');
  assert.equal(line('find', { window: 'w3', words: 'remove' }, { ok: true }), 'Searched Settings for “remove”');
  assert.equal(line('find', { words: 'remove' }, { ok: true }), 'Searched npm for “remove”');
  assert.equal(line('list', { what: 'ais' }, { ok: true }), 'Checked which AIs there are');
});
