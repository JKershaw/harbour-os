// harbour-os/files/room.md, "An app that is installed and one that is kept are two things."
import assert from 'node:assert/strict';
import test from 'node:test';
import { howKept, notKept } from '../kept-here.js';

const os = (kept, waits = []) => ({ files: { state: () => ({ waits }), keeps: async () => ({ kept, bytes: waits.reduce((sum, one) => sum + one.bytes, 0) }) } });
const waits = [{ app: 'big', folder: 'apps/big', bytes: 170e6 }, { app: 'big', folder: 'apps/big/node_modules', bytes: 4e6 }, { app: null, folder: 'site/node_modules', bytes: 9e6 }];

test('an app that was kept has nothing said about it', async () => {
  assert.deepEqual(await howKept(os(true), 'big'), { kept: true });
  assert.equal(notKept(os(true, waits), 'small'), null);
});

test('one without room says so, with all of its size', async () => {
  const { kept, note } = await howKept(os(false, waits.slice(0, 2)), 'big');
  assert.equal(kept, false);
  assert.match(note, /^Installed\. There is no room to keep it here, so after a reload it is fetched again, 174 MB\.$/);
  assert.equal(notKept(os(false, waits), 'big'), note);
});

test('a save that failed otherwise doesn’t claim that there is no room', async () => {
  assert.doesNotMatch((await howKept(os(false), 'big')).note, /room/);
});

test('a save that takes very long doesn’t hold up the answer', async () => {
  assert.deepEqual(await howKept({ files: { keeps: () => new Promise(() => {}) } }, 'big', 5), { note: 'Installed. It is still being saved.' });
});
