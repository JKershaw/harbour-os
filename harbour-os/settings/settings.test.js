// Built from canon/harbour-os/settings.md and controls.md: the decisions of Settings, without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChange } from './change.js';
import { describe } from './keys.js';
import { size, dots, contents, nameProblem, progress, when, sizes, savedness, inCopy, copyOf, noOtherKey } from './words.js';
import { createAis, signs, FILE } from './ais.js';
import { standIn } from './test/stand-in.js';

const person = { by: 'person' };
const ai = { by: 'assistant', name: 'Assistant' };
const setUp = () => {
  const os = standIn();
  let changed = 0;
  return { os, change: createChange(os, () => { changed += 1; }), changed: () => changed };
};
const code = (wanted) => (error) => error.code === wanted && Boolean(error.message);

test('change sets the look and says that nothing needs starting again', async () => {
  const { os, change, changed } = setUp();
  assert.deepEqual(await change({ look: 'dark' }, ai), { restart: [] });
  assert.equal(os.desktop.look(), 'dark');
  assert.equal(changed(), 1);
  await assert.rejects(change({ look: 'blue' }, ai), code('bad_input'));
  await assert.rejects(change({ look: 'dark', app: 'hello' }, ai), code('bad_input'));
});

test('change hands settings and words to Apps', async () => {
  const { os, change } = setUp();
  assert.deepEqual(await change({ app: 'weather', settings: { CITY: 'Oslo' }, extraArgs: ['--x'] }, ai), { restart: ['p1'] });
  assert.equal(os.records.get('apps', 'weather').settings.CITY, 'Oslo');
  await assert.rejects(change({ app: 'nope', settings: {} }, ai), code('not_found'));
  await assert.rejects(change({ app: 'weather' }, ai), code('bad_input'));
  await assert.rejects(change({}, ai), code('bad_input'));
  await assert.rejects(change({ app: 'weather', extraArgs: 'x' }, ai), code('bad_input'));
});

test('only the person sets a secret', async () => {
  const { change } = setUp();
  for (const from of [ai, { by: 'script' }, undefined]) {
    await assert.rejects(change({ app: 'weather', settings: { WEATHER_KEY: 'x' } }, from), code('not_allowed'));
    await assert.rejects(change({ app: 'weather', settings: { GITHUB_TOKEN: 'x' } }, from), code('not_allowed'));
  }
  await change({ app: 'weather', settings: { WEATHER_KEY: 'x' } }, person);
});

test('kept keys are named, explained and matched with their apps', () => {
  const os = standIn();
  const rows = describe(['app:weather:WEATHER_KEY', 'ai', 'github'], os.records.all('apps'));
  assert.deepEqual(rows.map((row) => row.key), ['github', 'ai', 'app:weather:WEATHER_KEY']);
  assert.deepEqual(rows[2], { key: 'app:weather:WEATHER_KEY', title: 'WEATHER_KEY for Weather', purpose: 'A key for the weather service', users: ['Weather'], app: 'weather', setting: 'WEATHER_KEY' });
  assert.deepEqual(rows[0].users, []);
});

test('sizes, secrets, names and times are said plainly', () => {
  assert.equal(size(12), '12 bytes');
  assert.equal(size(2_100_000_000), '2.1 GB');
  assert.equal(size(999_999), '1 MB');
  assert.equal(dots('ghp_abcdefghij9xyz'), 'ghp_••••••••9xyz');
  assert.equal(dots('short'), '••••••••');
  assert.equal(contents({ files: 1, apps: ['a', 'b'] }), '1 file, and the apps a and b');
  assert.equal(nameProblem(' garden ', [{ id: '1', name: 'Garden' }]), 'There is already a workspace called “garden”.');
  assert.equal(nameProblem('Garden', [{ id: '1', name: 'Garden' }], '1'), '');
  assert.ok(nameProblem('  ', []));
  assert.deepEqual(progress('Packing', 5, 10), { text: 'Packing 5 of 10', part: 0.5 });
  assert.deepEqual(progress({ stage: 'Packing' }), { text: 'Packing', part: null });
  assert.equal(when(new Date(2026, 11, 22, 23), new Date(2026, 11, 23, 1).getTime()), 'yesterday');
});

test('this workspace says how large it is, how large and when it was saved, and whether all of it is', () => {
  const now = new Date(2026, 11, 27, 15, 0).getTime();
  const at = new Date(2026, 11, 27, 14, 3).getTime();
  assert.equal(sizes('Mine', { bytes: 52_000_000, savedBytes: 48_300_000, at }, now), '“Mine” is 52 MB now. It was 48 MB when it was last saved, today at 14:03.');
  assert.equal(sizes('Mine', { bytes: 0, savedBytes: null, at: null }, now), '“Mine” is 0 bytes now. When it was last saved isn’t known.');
  assert.equal(sizes('Mine', { bytes: null, savedBytes: null, at }, now), 'How large “Mine” is now isn’t known. It was last saved today at 14:03, but how large it was then isn’t known.');
  assert.equal(savedness({ saved: 'saved', typed: [] }), 'Everything in it is saved.');
  assert.equal(savedness({ saved: 'saved', typed: ['/a'] }), 'Not everything in it is saved: what was typed into 1 file isn’t.');
  assert.match(savedness({ saved: 'saving' }), /^Not everything in it is saved yet/);
  assert.match(savedness({ saved: 'without packages' }), /^Not everything .*packages/);
  assert.equal(savedness({ saved: 'not saved', typed: ['/a', '/b'] }), 'Not everything in it is saved. Also unsaved: what was typed into 2 files.');
  assert.equal(savedness({}), 'Whether everything in it is saved isn’t known.');
});

test('a copy says with numbers what is in it, what is left out and what to connect again', () => {
  assert.deepEqual(inCopy({ files: 2, bytes: 4_000_000, apps: ['A', 'B'], left: ['Canon', 'shop'], leftBytes: 119_000_000, connect: ['GitHub'], keysIn: [] }, 'own'), [
    'Your files: 2 files, 4 MB.', 'The list of 2 apps with their versions, settings and data: A and B.',
    'Not in it: the packages of Canon and shop, 119 MB, which are fetched again.', 'To connect again: GitHub.']);
  assert.match(copyOf({ kind: 'all', made: Date.UTC(2026, 11, 28, 12) })[1], /28 December 2026/);
  assert.deepEqual(copyOf({}), []);
});

test('every AI has the first state that fits, and ais.json holds them without any key', async () => {
  const os = standIn();
  const ais = createAis(os);
  const file = async () => { await ais.look(); return JSON.parse(os.disk.get(FILE)); };
  const states = async () => (await file()).map((one) => one.state);
  assert.deepEqual(await states(), ['signed_out', 'missing', 'signed_out', 'missing', 'cannot', 'signed_out']);
  assert.deepEqual((await file()).map((one) => one.command), [null, null, 'claude', 'pi', 'kimi', null]);
  for (const one of await file()) assert.deepEqual(Object.keys(one), ['name', 'command', 'state', 'good_for']);

  os.pretend({ assistant: { service: 'ready', small: 'ready', why: null }, outside: 'Claude' });
  os.disk.set('/home/me/.claude/.credentials.json', 'secret text');
  assert.deepEqual(await states(), ['ready', 'ready', 'ready', 'missing', 'cannot', 'in_use']);
  os.records.all('programs'); // none yet
  os.records.change('apps', 'claude-code', { settings: { ANTHROPIC_API_KEY: { secret: true } } });
  assert.ok(!os.disk.get(FILE).includes('sk-ant'));

  os.pretend({ assistant: { service: 'in_use', small: 'missing', why: 'It hasn’t been downloaded yet.' } });
  assert.deepEqual((await states()).slice(0, 2), ['in_use', 'missing']);
  assert.equal(ais.now()[1].step, 'Install');
  os.pretend({ assistant: { service: 'signed_out', small: 'cannot', why: 'This browser has no WebGPU. Chrome or Edge on a newer computer can run it.' } });
  assert.deepEqual((await states()).slice(0, 2), ['signed_out', 'cannot']);
  assert.equal(ais.now()[0].step, 'Fill in a key');
  assert.equal(ais.now()[1].why, 'This browser has no WebGPU, so nothing here can change that.');
});

test('only the small one is good for one or two steps at a time, and ais.json keeps its words', async () => {
  const os = standIn();
  const ais = createAis(os);
  await ais.look();
  assert.deepEqual(ais.now().filter((row) => row.limit).map((row) => [row.key, row.limit]), [['small', 'one or two steps at a time']]);
  const small = JSON.parse(os.disk.get(FILE)).find((one) => one.name === 'Small AI in this browser');
  assert.deepEqual(small?.good_for ?? ['desktop'], ['desktop']);
});

test('ais.json is written only when something in it has changed', async () => {
  const os = standIn();
  let writes = 0;
  os.runtime.files.write = ((write) => (path, data) => { writes += 1; return write(path, data); })(os.runtime.files.write);
  const ais = createAis(os);
  for (let i = 0; i < 4; i += 1) await ais.look();
  assert.equal(writes, 1);
  os.pretend({ outside: 'Claude' });
  await ais.look();
  await ais.look();
  assert.equal(writes, 2);
});

test('a program of an AI that runs makes it in use, and what nobody can say is left out of the file', async () => {
  const os = standIn();
  os.records.all = ((all) => (kind) => (kind === 'programs' ? [{ id: 'p1', app: 'claude-code', state: 'running' }] : all(kind)))(os.records.all);
  os.records.change('apps', 'claude-code', { settings: { ANTHROPIC_API_KEY: { secret: true } } });
  delete os.outside.who;
  const ais = createAis(os);
  await ais.look();
  const file = JSON.parse(os.disk.get(FILE));
  assert.equal(file.find((one) => one.command === 'claude').state, 'in_use');
  assert.ok(!file.some((one) => one.name === 'An AI on your own computer'));
  assert.equal(ais.now().at(-1).state, null);
});

test('an Assistant that can’t be asked is given no made-up state', async () => {
  const os = standIn();
  delete os.assistant.ready;
  const ais = createAis(os);
  await ais.look();
  assert.equal(ais.now()[0].state, null);
  assert.ok(!JSON.parse(os.disk.get(FILE)).some((one) => one.name === 'Assistant'));
});

test('a setting or a file shows that somebody is signed in', () => {
  assert.deepEqual(signs(['A_KEY', '~/.x/auth.json']), { settings: ['A_KEY'], files: ['~/.x/auth.json'] });
  assert.deepEqual(signs({ settings: ['A'], files: ['/b'] }), { settings: ['A'], files: ['/b'] });
});

test('ais.json is written again after a restart of the runtime', async () => {
  const os = standIn();
  let ready = true;
  os.starting.state = () => ({ ready });
  const ais = createAis(os);
  await ais.look();
  ready = false;
  os.disk.clear(); // the folder is made afresh
  await ais.look();
  assert.equal(os.disk.size, 0);
  ready = true;
  await ais.look();
  assert.ok(os.disk.has(FILE));
});

test('the Assistant and the small one can be tried where the Assistant has ask', async () => {
  const asks = async (os) => {
    const ais = createAis(os);
    await ais.look();
    return ais.now().filter((row) => row.key === 'assistant' || row.key === 'small').map((row) => row.ask);
  };
  const os = standIn(null);
  assert.deepEqual(await asks(os), ['service', 'small']);
  delete os.assistant.ask;
  assert.deepEqual(await asks(os), [undefined, undefined]);
});

test('nobody is told that no key is kept while GitHub’s account is', () => {
  assert.equal(noOtherKey(null), 'No key is kept.');
  assert.doesNotMatch(noOtherKey('ada'), /No key is kept/);
  assert.match(noOtherKey('ada'), /GitHub account is kept/);
});
