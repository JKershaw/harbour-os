// What canon/parts.md and canon/harbour-os/things/records.md say about records, with plain Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../index.js';

// A stand-in for the browser's storage, and for Permissions' `hide`.
const storage = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };
const inBrowser = (kept) => Object.defineProperty(globalThis, 'localStorage', { value: kept, configurable: true });
const make = () => { inBrowser(storage()); return create({ permissions: { hide: (t) => t.replaceAll('sk-secret', '••••') } }); };
const heard = (records) => { const all = []; records.on((news) => all.push(news)); return all; };

test('add, get, all, change and remove, told before they return', () => {
  const records = make();
  const news = heard(records);
  const window = records.add('windows', { shows: { screen: 'files' }, x: 1 });
  assert.equal(typeof window.id, 'string');
  assert.equal(news.at(-1).record, window);
  assert.deepEqual(records.all('windows'), [window]);
  records.change('windows', window.id, { x: 2, shows: { screen: 'files' } });
  assert.equal(records.get('windows', window.id).x, 2);
  records.change('windows', window.id, { x: undefined });
  assert.ok(!('x' in records.get('windows', window.id)));
  records.remove('windows', window.id);
  assert.deepEqual(news.at(-1), { kind: 'windows', id: window.id, record: null });
  assert.equal(records.get('windows', window.id), undefined);
});

test('read-only, and apart from the object that was handed over', () => {
  const records = make();
  const given = { id: 'hello', start: { args: ['a'] } };
  const app = records.add('apps', given);
  given.start.args.push('b');
  assert.deepEqual(app.start.args, ['a']);
  assert.throws(() => { app.name = 'x'; }, TypeError);
  assert.throws(() => app.start.args.push('c'), TypeError);
});

test('what fails, and what tells nobody', () => {
  const records = make();
  const app = records.add('apps', { id: 'hello', width: 1 });
  const news = heard(records);
  assert.throws(() => records.change('apps', 'nothing', {}), { code: 'not_found' });
  assert.throws(() => records.change('apps', 'hello', { id: 'other' }), { code: 'bad_input' });
  assert.throws(() => records.change('apps', 'hello', { id: undefined }), { code: 'bad_input' });
  assert.throws(() => records.add('apps', { id: 'hello' }), { code: 'failed' });
  assert.equal(records.change('apps', 'hello', { width: 1, gone: undefined }), app);
  records.remove('apps', 'nothing');
  records.setValue('a', undefined);
  records.setValue('b', { x: 1 });
  records.setValue('b', { x: 1 });
  assert.deepEqual(news.map((n) => [n.kind, n.id]), [['values', 'b']]);
  records.setValue('b', undefined);
  assert.equal(news.at(-1).record, null);
});

test('a listener that changes the record again leaves nobody with the old state; one that throws stops nobody', () => {
  const records = make();
  records.on(({ kind, record }) => { if (kind === 'programs' && record?.state === 'starting') records.change(kind, record.id, { state: 'running' }); });
  records.on(() => { throw new Error('expected in this test'); });
  const news = heard(records);
  const quiet = console.error;
  console.error = () => {};
  records.add('programs', { state: 'starting' });
  console.error = quiet;
  assert.deepEqual(news.map((n) => n.record.state), ['running']);
});

test('activity: oldest first, secrets covered, repeated page errors are one line, newest 500', () => {
  const records = make();
  const from = { by: 'person' };
  records.log({ type: 'page', text: 'x is sk-secret', app: 'hello', program: 'p1', from });
  records.log({ type: 'action', text: 'open', from });
  records.log({ type: 'page', text: 'x is sk-secret', app: 'hello', program: 'p2', from });
  records.log({ type: 'action', text: 'open', from });
  const lines = records.all('activity');
  assert.deepEqual(lines.map((l) => [l.text, l.times]), [['open', 1], ['x is ••••', 2], ['open', 1]]);
  assert.equal(lines[1].program, 'p2');
  assert.throws(() => records.log({ type: 'other', text: '' }), { code: 'bad_input' });
  const news = heard(records);
  for (let i = 0; i < 600; i++) records.log({ type: 'program', text: `n${i}` });
  assert.equal(records.all('activity').length, 500);
  assert.equal(records.all('activity')[0].text, 'n100');
  assert.ok(news.some((n) => n.record === null));
});

test('a line about a site keeps the site, is one line when it comes again, and comes back from a save', () => {
  const records = make();
  const refused = { type: 'site', text: 'Kimi couldn’t reach `api.example.com`.', app: 'kimi', site: 'api.example.com' };
  const news = heard(records);
  const first = records.log({ ...refused, program: 'p1' });
  assert.equal(first.site, 'api.example.com');
  assert.equal(news.at(-1).record, first);
  records.log({ ...refused, site: 'other.example.com', program: 'p1' });
  records.log({ ...refused, program: 'p2' });
  assert.deepEqual(records.all('activity').map((l) => [l.site, l.times, l.program]), [['other.example.com', 1, 'p1'], ['api.example.com', 2, 'p2']]);
  assert.ok(!('site' in records.log({ type: 'program', text: 'x' })));
  const later = make();
  later.load(JSON.parse(JSON.stringify(records.snapshot())));
  assert.equal(later.all('activity')[1].site, 'api.example.com');
});

test('who opened a program is kept through a save', () => {
  const records = make();
  for (const opened of ['page', 'terminal']) {
    const program = records.add('programs', { app: 'terminal', state: 'running', opened, pages: [] });
    records.add('windows', { shows: { program: program.id } });
  }
  const later = make();
  later.load(JSON.parse(JSON.stringify(records.snapshot())));
  assert.deepEqual(later.all('programs').map((p) => [p.opened, p.state]), [['page', 'stopped'], ['terminal', 'stopped']]);
});

test('snapshot and load', () => {
  const records = make();
  records.add('apps', { id: 'hello' });
  const running = records.add('programs', { app: 'hello', state: 'running', pages: [{ port: 4001 }] });
  const crashed = records.add('programs', { app: 'hello', state: 'crashed', exit: 1, why: 'Broke.', pages: [] });
  records.add('programs', { app: 'hello', state: 'stopped' }); // no window
  const main = records.add('windows', { shows: { program: running.id }, loaded: true, errors: [{}] });
  records.add('windows', { shows: { program: running.id, port: 4002 } });
  records.add('windows', { shows: { program: crashed.id } });
  records.add('windows', { shows: { screen: 'files' } });
  const question = records.add('questions', { text: '?' });
  records.setValue('view', { zoom: 2 });
  const saved = JSON.parse(JSON.stringify(records.snapshot()));
  assert.deepEqual(Object.keys(saved), ['apps', 'programs', 'windows', 'activity', 'values', 'last']);
  assert.deepEqual(saved.programs.map((p) => [p.state, p.exit, 'pages' in p]), [['stopped', undefined, false], ['crashed', 1, false]]);
  assert.equal(saved.windows.length, 3);
  assert.ok(!('loaded' in saved.windows[0]) && !('errors' in saved.windows[0]));

  const later = make();
  const news = heard(later);
  later.load(saved);
  assert.deepEqual(later.value('view'), { zoom: 2 });
  assert.equal(later.get('windows', main.id).loaded, false);
  assert.ok(news.findIndex((n) => n.kind === 'programs') < news.findIndex((n) => n.kind === 'windows'));
  assert.ok(Number(later.add('questions', {}).id.slice(1)) > Number(question.id.slice(1)), 'no id twice');
  assert.deepEqual(JSON.parse(JSON.stringify(later.snapshot())).windows, saved.windows);
  news.length = 0;
  later.load(later.snapshot()); // the question goes, the rest is as it was
  assert.deepEqual(news.map((n) => [n.kind, n.record]).filter(([k]) => k === 'questions'), [['questions', null]]);
  assert.ok(!news.some((n) => n.kind === 'apps'));
  later.load({});
  assert.deepEqual(later.all('windows'), []);
});

test('an id is not given again after a reload that came before any save', () => {
  const kept = storage();
  inBrowser(kept);
  const first = create({}).add('programs', {}).id;
  assert.notEqual(create({}).add('programs', {}).id, first);
});

test('activity: a file that was handed out is a line of its own each time, and comes back from a save', () => {
  const records = make();
  const handed = { type: 'file', text: 'Canon handed `bakery.zip` to this device.', app: 'canon', program: 'p1' };
  records.log(handed);
  records.log(handed);
  const later = make();
  later.load(JSON.parse(JSON.stringify(records.snapshot())));
  assert.deepEqual(later.all('activity').map((l) => [l.type, l.times]), [['file', 1], ['file', 1]]);
});

test('a program that was alive comes back as one that somebody stopped, since it was found stopped', () => {
  const records = make();
  const states = ['waiting', 'starting', 'running', 'stopping'];
  for (const state of states) {
    const program = records.add('programs', { app: 'terminal', state, asked: false, since: 5, title: 'mine', pages: [] });
    records.add('windows', { shows: { program: program.id } });
  }
  const ended = [{ state: 'stopped', asked: false, since: 5, exit: 0 }, { state: 'crashed', asked: false, since: 5, exit: 3 }];
  for (const fields of ended) records.add('windows', { shows: { program: records.add('programs', { app: 'terminal', ...fields }).id } });
  const saved = JSON.parse(JSON.stringify(records.snapshot()));
  assert.deepEqual(records.snapshot(), records.snapshot(), 'saving the same twice gives the same');
  const from = Date.now();
  const later = make();
  later.load(saved);
  const all = later.all('programs');
  for (const program of all.slice(0, states.length)) {
    assert.deepEqual([program.state, program.asked, program.title, 'exit' in program], ['stopped', true, 'mine', false]);
    assert.ok(program.since >= from && program.since <= Date.now());
  }
  assert.deepEqual(all.slice(states.length).map((p) => [p.state, p.asked, p.since, p.exit]), [['stopped', false, 5, 0], ['crashed', false, 5, 3]]);
  // Somebody else's file may still say that one is running.
  later.load({ programs: [{ id: 'p90', state: 'running', asked: false, since: 5 }] });
  assert.deepEqual([later.get('programs', 'p90').state, later.get('programs', 'p90').asked, later.get('programs', 'p90').since > 5], ['stopped', true, true]);
});

test('a function that comes along is in no record', () => {
  const records = make();
  const line = records.log({ type: 'action', text: 'open', from: { by: 'assistant', onStop: () => {} } });
  assert.deepEqual(line.from, { by: 'assistant' });
});
