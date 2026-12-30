// What Controls decides without a screen: `node --test controls/test/checks.test.js`. Takes a few seconds.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { create } from '../index.js';
import { build } from '../build.js';
import { offerTools } from '../tools.js';
import { readKey, forTerminal } from '../inside/keys.js';
import { standIns } from './stand-ins.js';

const sleep = (ms) => new Promise((go) => setTimeout(go, ms));
const AI = { by: 'assistant', name: 'Assistant' };
const PERSON = { by: 'person' };

function desktop() {
  const os = standIns();
  os.controls = create(os);
  os.records.add('apps', { id: 'terminal', name: 'Terminal', settings: {} });
  os.records.add('apps', { id: 'hello', name: 'Hello', settings: { KEY: 'by accident' }, wants: [{ name: 'KEY', secret: true }] });
  os.controls.begin();
  return { os, controls: os.controls, do: os.controls.do };
}
const fails = async (promise, code, words) => { const answer = await promise; assert.equal(answer.ok, false, JSON.stringify(answer)); assert.equal(answer.code, code, answer.message); if (words) assert.match(answer.message, words); return answer; };

test('Stop it tells whoever asked, also between two actions, and what was under way says why it ended', async () => {
  const os = standIns();
  let stop;
  os.desktop.using = (from) => { stop = from.stop; };
  os.controls = create(os);
  os.controls.begin();
  os.controls.handle('view', () => ({}));
  os.controls.handle('type', () => new Promise(() => {}));
  const { program } = os.programs.start('hello');
  for (const by of ['assistant', 'outside']) {
    let told = 0;
    const asker = () => {
      const answer = new AbortController();
      const from = { by, name: by, onStop: () => { told++; answer.abort(); } };
      return (action, input) => os.controls.do(action, input, from, { signal: answer.signal });
    };
    const first = asker();
    assert.equal((await first('view', { all: true })).ok, true);
    stop();
    assert.equal(told, 1);
    assert.equal((await first('view', { all: true })).ok, false);

    const second = asker();
    const under = second('type', { program, text: 'x' });
    const waiting = second('view', { all: true });
    await new Promise((go) => setTimeout(go, 20));
    stop();
    assert.equal(told, 2);
    assert.equal((await under).code, 'not_allowed');
    assert.equal((await waiting).ok, false, 'what was waiting its turn isn\'t done either');
  }
});

test('the script for pages is made from the files as they are now', () => {
  assert.equal(readFileSync(new URL('../page-script.js', import.meta.url), 'utf8'), build(), 'run `node controls/build.js`');
});

test('the list has every action of the page, and is a copy each time', () => {
  const { controls } = desktop();
  const page = 'about status list look find read_terminal read_file wait open run close arrange view reload stop start_again type press use write_file delete_file install uninstall change answer'.split(' ');
  assert.deepEqual(controls.actions.map((one) => one.name), page);
  for (const one of controls.actions) {
    assert.deepEqual(Object.keys(one), ['name', 'description', 'input', 'changes']);
    assert.equal(one.input.type, 'object');
    assert.doesNotMatch(JSON.stringify(one), /\d+ seconds/, one.name);
  }
  controls.actions[0].name = 'changed';
  assert.equal(controls.actions[0].name, 'about');
  const say = (name) => controls.actions.find((one) => one.name === name).description;
  assert.match(say('run'), /`PORT`/);
  assert.equal(controls.actions.filter((one) => /`PORT`/.test(one.description)).length, 1);
  assert.match(say('list'), /read_file/);
  assert.match(say('install'), /node-red/);
  assert.deepEqual(controls.actions.filter((one) => !one.changes).map((one) => one.name), 'about status list look find read_terminal read_file wait'.split(' '));
});

test('input that doesn\'t fit says what would', async () => {
  const { do: act } = desktop();
  await fails(act('opn'), 'bad_input', /There are: `about`, `status`.*`open`/);
  await fails(act('open'), 'bad_input', /one of `app`, `screen`, `port`/);
  await fails(act('open', { app: 'hello', port: 3000 }), 'bad_input', /not several/);
  await fails(act('open', { application: 'hello' }), 'bad_input', /doesn't take `application`.*`app`/);
  await fails(act('open', { app: 'terminl' }), 'not_found', /There is no app called `terminl`\. There are: `terminal`, `hello`\./);
  await fails(act('open', { screen: 'filez' }), 'not_found', /`files`, `settings`/);
  await fails(act('open', { app: 'hello', args: 'a b' }), 'bad_input', /has to be a list/);
  await fails(act('open', { app: 'hello', args: ['a', 1] }), 'bad_input', /number 2, has to be a text/);
  await fails(act('open', { port: 1.5 }), 'bad_input', /whole number/);
  await fails(act('open', 'hello'), 'bad_input', /object/);
  await fails(act('list', { what: 'files' }), 'bad_input', /`apps` or/);
  await fails(act('run', { command: '  ' }), 'bad_input', /empty/);
  await fails(act('run', { command: 'ls', seconds: -1 }), 'bad_input', /0 or more/);
  await fails(act('read_file', { path: 'notes.txt' }), 'bad_input', /`\/home\/me\/notes\.txt`/);
  await fails(act('read_file', { path: '~/a/b.txt' }), 'bad_input', /`\/home\/me\/a\/b\.txt`/);
  await fails(act('close', { finished: false }), 'bad_input');
  await fails(act('close', { window: 'nope' }), 'not_found', /None are open/);
  await fails(act('wait', { program: 'x', for: 'text' }), 'bad_input', /needs `text`/);
  await fails(act('install', { source: 'express' }), 'bad_input', /npm:NAME/);
  await fails(act('change', { app: 'hello' }), 'bad_input', /settings/);
  await fails(act('view', { window: 'x', zoom: 1 }), 'bad_input');
  await fails(act('open', { app: 'hello' }), 'not_ready', /can do `open`/);
});

test('null counts as not given, defaults are put in, and ids may be numbers', async () => {
  const { os, controls, do: act } = desktop();
  let got;
  controls.handle('install', (input) => { got = input; return { app: 'x' }; });
  controls.handle('uninstall', (input) => { got = input; return {}; });
  controls.handle('arrange', (input) => { got = input; return {}; });
  assert.deepEqual(await act('install', { source: 'npm:x', seconds: null }), { ok: true, app: 'x' });
  assert.deepEqual(got, { source: 'npm:x', seconds: 120 });
  await act('uninstall', { app: 'hello', keep_data: false });
  assert.deepEqual(got, { app: 'hello', keep_data: false });
  os.records.add('windows', { id: 7, shows: { screen: 'files' }, layer: 1 });
  assert.equal((await act('arrange', { window: '7', front: true })).ok, true);
  assert.equal(got.window, 7);
  assert.equal((await act('arrange', { window: 7, front: true })).ok, true);
});

test('what is thrown becomes an answer, with its other fields, and secrets are covered', async () => {
  const { os, controls, do: act } = desktop();
  controls.handle('install', () => { throw Object.assign(new Error('Waiting for the person.'), { code: 'waiting', question: 'q1' }); });
  assert.deepEqual(await act('install', { source: 'npm:x' }, AI), { question: 'q1', ok: false, code: 'waiting', message: 'Waiting for the person.' });
  controls.handle('read_file', () => { throw Object.assign(new Error('No s3cret-key-1234 there'), { code: 'ENOENT' }); });
  assert.deepEqual(await act('read_file', { path: '/a' }), { ok: false, code: 'failed', message: 'No s3cr••••••••1234 there' });
  controls.handle('read_file', () => ({ text: 'KEY=s3cret-key-1234', more: undefined }));
  assert.deepEqual(await act('read_file', { path: '/a' }, AI), { ok: true, text: 'KEY=s3cr••••••••1234' });
  assert.equal((await act('read_file', { path: '/a' }, PERSON)).text, 'KEY=s3cret-key-1234');
  const told = os.records.all('activity').map((one) => one.text);
  assert.deepEqual(told, ['Installing x, waiting for you', 'Couldn\'t read /a: No s3cr••••••••1234 there', 'Read /a']);
  assert.deepEqual((await act('list', { what: 'apps' })).items[1].settings, { KEY: { secret: true } });
  await fails(act('change', { app: 'hello', settings: { KEY: 'x' } }, AI), 'not_allowed', /Hello in the Store/);
});

test('one after another, but nothing holds up the person', async () => {
  const { controls, do: act } = desktop();
  const order = [];
  const slow = (name, ms) => controls.handle(name, async (input) => { order.push(`${name} begins`); await sleep(ms); order.push(`${name} ends`); return {}; });
  slow('find', 150);
  slow('view', 10);
  slow('run', 100);
  slow('install', 200);
  await Promise.all([act('find', { words: 'x' }, AI), act('view', {}, AI), act('view', {}, PERSON)]);
  assert.ok(order.indexOf('view ends') < order.indexOf('find ends'), order.join());
  assert.ok(order.lastIndexOf('view begins') > order.indexOf('find ends'), order.join());
  order.length = 0;
  await Promise.all([act('install', { source: 'npm:x' }, AI), act('run', { command: 'ls', seconds: 5 }, AI), act('view', {}, AI)]);
  assert.equal(order.indexOf('view ends') < order.indexOf('run ends') && order.indexOf('run ends') < order.indexOf('install ends'), true, order.join());
  order.length = 0;
  await Promise.all([act('run', { command: 'ls' }, AI), act('view', {}, AI)]);
  assert.deepEqual(order, ['run begins', 'run ends', 'view begins', 'view ends']);
});

test('something slow that the person did doesn\'t block their next click for long', async () => {
  const { controls, do: act } = desktop();
  controls.handle('uninstall', () => new Promise(() => {}));
  controls.handle('view', () => ({ zoom: 1 }));
  act('uninstall', { app: 'hello' }, PERSON);
  const since = Date.now();
  await act('view', {}, PERSON);
  assert.ok(Date.now() - since < 1500);
});

test('cancelling answers at once, and what was waiting its turn isn\'t done', async () => {
  const { controls, do: act } = desktop();
  let seen;
  let views = 0;
  controls.handle('find', (input, from, signal) => new Promise((resolve) => { seen = signal; signal.addEventListener('abort', () => resolve({})); }));
  controls.handle('view', () => { views += 1; return {}; });
  const stop = new AbortController();
  const both = [act('find', { words: 'x' }, AI, { signal: stop.signal }), act('view', {}, AI, { signal: stop.signal })];
  await sleep(20);
  stop.abort();
  await fails(both[0], 'failed', /cancelled/);
  await fails(both[1], 'failed', /cancelled/);
  assert.equal(seen.aborted, true);
  assert.equal(views, 0);
});

test('who asked is told to the desktop and to Activity', async () => {
  const { os, controls, do: act } = desktop();
  controls.handle('open', () => { const { program, window } = os.programs.start('hello'); return { program, window, was_open: false }; });
  const { window, program } = await act('open', { app: 'hello' }, { by: 'outside', name: 'Claude' });
  assert.deepEqual(os.desktop.usings, [['Claude', undefined], ['Claude', window]]);
  const [line] = os.records.all('activity');
  assert.deepEqual({ ...line, id: 0 }, { type: 'action', text: 'Opened Hello', from: { by: 'outside', name: 'Claude' }, app: 'hello', program, id: 0 });
  await act('open', { app: 'hello' }, PERSON);
  assert.equal(os.records.all('activity').length, 1);
  assert.equal(os.desktop.usings.length, 2);
});

test('status, and not ready', async () => {
  const { os, controls, do: act } = desktop();
  const { program, window } = os.programs.start('hello');
  os.records.add('questions', { id: 'q', app: 'hello', text: 'May I?' });
  assert.deepEqual(await act('status'), { version: 'abc123', workspace: 'My workspace', stage: 'Ready', ready: true, saved: 'saved', layout: 'desktop', front: window, windows: 1, programs: 1, questions: [{ app: 'hello', text: 'May I?', id: 'q' }], space: { x: 0, y: 0, width: 1200, height: 700, zoom: 1 }, ok: true });
  for (const now of ['phone', 'tablet', 'desktop']) {
    os.desktop.layout = () => ({ now });
    assert.equal((await act('status')).layout, now);
  }
  os.programs.end(program, 1);
  assert.equal((await act('status')).programs, 0);
  os.starting.now = { version: 'abc123', stage: 'Bringing back your files', ready: false };
  controls.handle('run', () => ({}));
  await fails(act('run', { command: 'ls' }), 'not_ready', /Bringing back your files/);
  assert.equal((await act('status')).ready, false);
  assert.deepEqual((await act('list', { what: 'screens' })).items[0], { name: 'files', title: 'Files' });
  const early = create(standIns());
  await fails(early.do('status'), 'not_ready');
});

test('wait: text, ended, page, and running out of time', async () => {
  const { os, do: act } = desktop();
  const { program, window } = os.programs.start('hello');
  os.programs.print(program, 'one\r\ntwo');
  assert.equal((await act('wait', { program, for: 'text', text: 'one\ntwo' })).happened, true);
  const late = act('wait', { program, for: 'text', text: 'three' });
  setTimeout(() => os.programs.print(program, 'thr'), 20);
  setTimeout(() => os.programs.print(program, 'ee'), 40);
  assert.equal((await late).happened, true);
  const out = await act('wait', { program, for: 'page', seconds: 0.1 });
  assert.equal(out.ok, true);
  assert.equal(out.happened, false);
  assert.equal(out.window, window);
  const page = act('wait', { program, for: 'page' });
  os.records.change('programs', program, { pages: [{ port: 4001, address: 'x' }] });
  await sleep(20);
  os.records.change('windows', window, { loaded: true });
  assert.equal((await page).happened, true);
  const never = act('wait', { program, for: 'text', text: 'never' });
  const last = act('wait', { program, for: 'text', text: 'goodbye' });
  const ended = act('wait', { program, for: 'ended' });
  await sleep(20);
  os.programs.print(program, 'goodbye');
  os.programs.end(program, 3);
  assert.equal((await never).happened, false);
  assert.equal((await last).happened, true);
  assert.equal((await ended).happened, true);
  assert.equal((await ended).program.exit, 3);
});

test('keys', async () => {
  const sent = (text, far) => { const key = readKey(text); return key && forTerminal(key, far); };
  assert.equal(sent('Enter'), '\r');
  assert.equal(sent('Ctrl+C'), '\x03');
  assert.equal(sent('ctrl+c'), '\x03');
  assert.equal(sent('Ctrl+D'), '\x04');
  assert.equal(sent('ArrowUp'), '\x1b[A');
  assert.equal(sent('ArrowUp', true), '\x1bOA');
  assert.equal(sent('Shift+Tab'), '\x1b[Z');
  assert.equal(sent('Alt+b'), '\x1bb');
  assert.equal(sent('+'), '+');
  assert.equal(sent('Ctrl+ArrowRight'), '\x1b[1;5C');
  assert.equal(sent('é'), 'é');
  assert.equal(sent('Space'), ' ');
  assert.equal(readKey('Ctrl++').key, '+');
  assert.equal(readKey('Ctrl+C').key, 'c');
  assert.equal(readKey('Banana'), null);
  assert.equal(readKey('Foo+C'), null);
  const { os, do: act } = desktop();
  const { program, window } = os.programs.start('terminal');
  assert.deepEqual(await act('press', { window, key: 'Ctrl+C' }), { ok: true });
  os.programs.print(program, 'x\x1b[?1h');
  await act('press', { window, key: 'Down' });
  assert.deepEqual(os.programs.typed, [[program, '\x03'], [program, '\x1bOB']]);
  await fails(act('press', { window, key: 'Banana' }), 'bad_input', /no key called/);
  os.programs.end(program, 0);
  await fails(act('press', { window, key: 'a' }), 'ended');
});

test('all windows, their order and the halves', async () => {
  const { controls, do: act } = desktop();
  const given = [];
  for (const name of ['arrange', 'view']) controls.handle(name, (input) => { given.push([name, input]); return {}; });
  assert.equal((await act('arrange', { tidy: true })).ok, true);
  assert.equal((await act('view', { all: true })).ok, true);
  assert.deepEqual(given, [['arrange', { tidy: true }], ['view', { all: true }]]);
  await fails(act('arrange', {}), 'bad_input', /needs a `window`, or `tidy`/);
  await fails(act('arrange', { tidy: true, x: 1 }), 'bad_input', /nothing else/);
  await fails(act('arrange', { window: 'w', half: 'top' }), 'bad_input', /`left` or `right`/);
  await fails(act('arrange', { window: 'w', half: 'left', width: 3 }), 'bad_input', /doesn't go with `width`/);
  await fails(act('view', { all: true, zoom: 1 }), 'bad_input', /nothing else/);
});

test('what is new in the input: `ticked`, `find` in a window, and `install` only over https', async () => {
  const { os, controls, do: act } = desktop();
  const given = [];
  controls.handle('answer', (input) => { given.push(input); return {}; });
  controls.handle('find', (input) => { given.push(input); return { items: [] }; });
  os.records.add('questions', { id: 'q1', app: 'x', text: 'May I?', box: 'Always' });
  assert.deepEqual(await act('answer', { question: 'q1', allow: true, ticked: true }, AI), { ok: true });
  assert.deepEqual(given[0], { question: 'q1', allow: true, ticked: true });
  assert.deepEqual(await act('find', { words: 'slides' }), { ok: true, items: [] });
  await fails(act('find', { words: 'slides', window: 'gone' }), 'not_found', /no window/);
  assert.equal(given.length, 2, 'with a window it is not for Apps');
  await fails(act('install', { source: 'http://example.com/a.tgz' }), 'bad_input', /https/);
});

test('a number of seconds that no timer can count is the largest one', async () => {
  const { os, do: act } = desktop();
  const given = [];
  os.controls.handle('run', (input) => { given.push(input.seconds); return {}; });
  os.controls.handle('install', (input) => { given.push(input.seconds); return {}; });
  for (const seconds of [2147483, 2147484, 3e6, 1e12, Infinity]) {
    await act('run', { command: 'true', seconds });
    await act('install', { source: 'npm:marked', seconds });
  }
  assert.ok(given.length === 10 && given.every((one) => one === 2147483), String(given));
  await fails(act('run', { command: 'true', seconds: -Infinity }), 'bad_input');
  await fails(act('run', { command: 'true', seconds: NaN }), 'bad_input');
});

test('wait never says that a secret, or a piece of one, was printed', async () => {
  const { os, do: act } = desktop();
  os.permissions.secrets.set('app:hello:KEY', 'pa ss/w0rd');
  os.permissions.secrets.set('github', JSON.stringify({ token: 'tok-9876543210' }));
  const { program } = os.programs.start('hello');
  os.programs.print(program, 'KEY=s3cret-key-1234\r\nat http://x/?p=pa%20ss%2Fw0rd and tok-9876543210\r\nready\r\n');
  const happened = async (text) => (await act('wait', { program, for: 'text', text, seconds: 0.05 })).happened;
  for (const text of ['s3cret-key-1234', 's', 's3cr', '-key-', '1234', 's3cret-key-1234\n', ' s3cret', 's3cret-\nkey', 'KEY=s', 'KEY=s3cret-key-1234', 'Y=s3cr', '34\n', 'pa ss/w0rd', 'pa%20ss', '?p=pa', 'tok-98765', ' and tok', 's3cr••••••••1234']) assert.equal(await happened(text), false, text);
  for (const text of ['ready', 'KEY=', 'http://x/?p=', ' and ']) assert.equal(await happened(text), true, text);
  // It is the same when it is printed only later.
  const later = act('wait', { program, for: 'text', text: 'cret-k', seconds: 0.3 });
  os.programs.print(program, 'cret-k\r\n');
  assert.equal((await later).happened, false);
});

test('no half of a secret is left where a text is cut short', async () => {
  const { os, do: act } = desktop();
  os.controls.handle('run', () => ({}));
  await act('run', { command: `${'x'.repeat(90)} s3cret-key-1234` }, AI);
  const [line] = os.records.all('activity').map((one) => one.text);
  assert.doesNotMatch(line, /cret/, line);
});

test('what has nothing to load is bad input, and a list of AIs that is broken gets a sentence', async () => {
  const { os, do: act } = desktop();
  const { window, program } = os.programs.start('terminal');
  await fails(act('reload', { window }), 'bad_input', /no page to load|has no page/);
  os.programs.end(program, 1);
  await fails(act('reload', { window }), 'ended');
  os.runtime.files.kept.set('/home/me/.harbour-os/ais.json', '{ broken');
  await fails(act('list', { what: 'ais' }), 'failed', /can't be read just now/);
  assert.match((await act('about')).for_the_person.join(' '), /starts again after a crash, where it hands out its files/);
});

test('a line of Activity is never cut inside a word, so a key that becomes known later is still covered whole', async () => {
  const { os, do: act } = desktop();
  os.controls.handle('run', () => ({}));
  const key = 'sk-later-0123456789abcdefghijklmnopqrstuvwxyz';
  await act('run', { command: `curl -s https://api.example.com/v1/models --header "x-api-key: ${key}"` }, AI);
  os.permissions.secrets.set('app:x:KEY', key);
  const [line] = os.records.all('activity');
  assert.match(line.text, /x-api-key: …$/);
});

test('Stop it ends every script’s wait, whatever it calls itself, and also what was waiting its turn', async () => {
  const { os, do: act } = desktop();
  let stop;
  os.desktop.using = (from) => { stop = from.stop; };
  const { program } = os.programs.start('terminal');
  const waits = [{ by: 'script' }, { by: 'script', name: 'another' }].map((from) => act('wait', { program, for: 'ended' }, from));
  os.controls.handle('uninstall', () => sleep(50).then(() => ({})));
  const written = [];
  os.controls.handle('write_file', (input) => { written.push(input); return {}; });
  const first = act('uninstall', { app: 'terminal' }, AI);
  const queued = act('write_file', { path: '/a', text: '' }, AI);
  await sleep(10);
  stop();
  await fails(first, 'not_allowed', /Stop it/);
  await fails(queued, 'not_allowed', /Stop it/);
  assert.deepEqual(written, [], 'what waited its turn isn’t done');
  await act('wait', { program, for: 'ended', seconds: 0 }, { by: 'script' });
  stop();
  for (const wait of waits) await fails(wait, 'not_allowed', /Stop it/);
  await fails(act('wait', {}, { by: 'script' }), 'not_allowed', /Stop it/);
});

test('each action is a tool of WebMCP, and a browser that refuses hears nothing', async () => {
  const tools = [];
  globalThis.document = { modelContext: { registerTool: (tool) => { tools.push(tool); return Promise.reject(new Error('no')); } } };
  try { offerTools(create(standIns()).actions, async (name, input) => ({ ok: true, name, input })); } finally { delete globalThis.document; }
  const list = create(standIns()).actions;
  assert.deepEqual(tools.map((one) => [one.name, one.description, one.inputSchema, one.annotations.readOnlyHint]), list.map((one) => [one.name, one.description, one.input, !one.changes]));
  assert.deepEqual(await tools[0].execute({}), { ok: true, name: 'about', input: {} });
  await sleep(0);
});

test('status says what the desktop waits for, and how saving stands while it isn\'t saved', async () => {
  const { os, do: act } = desktop();
  assert.equal('blocked' in await act('status'), false);
  assert.equal('saving' in await act('status'), false);

  os.starting.now = { version: 'abc123', stage: 'Getting ready', ready: true, blocked: { why: 'My workspace is open in another tab of this browser', choices: ['Take over here', 'New workspace'] } };
  const held = await act('status');
  assert.deepEqual([held.ready, held.blocked], [false, { why: 'My workspace is open in another tab of this browser', choices: ['Take over here', 'New workspace'] }]);
  await fails(act('run', { command: 'ls' }), 'not_ready', /can't open yet: My workspace is open in another tab of this browser\. Ask the person to choose: “Take over here”, “New workspace”/);

  os.files.now = { saved: 'saving', why: null, progress: { doing: 'Writing', done: 40, total: 75 }, own: { safe: false, at: 1000 } };
  assert.deepEqual((await act('status')).saving, { own_files_safe: false, own_files_saved_at: 1000, doing: 'Writing', done: 40, total: 75 });
  os.files.now = { saved: 'not saved', why: 'It broke near s3cret-key-1234', progress: null, own: { safe: false, at: null } };
  assert.deepEqual((await act('status')).saving, { own_files_safe: false, why: 'It broke near s3cr••••••••1234' });
  os.files.now = { saved: 'without packages', why: null, progress: null, own: { safe: true, at: 2000 } };
  assert.deepEqual((await act('status')).saving, { own_files_safe: true, own_files_saved_at: 2000 });
});

test('about says whether the tab can be closed, and while something is to be decided nothing of apps and windows', async () => {
  const { os, do: act } = desktop();
  os.programs.start('hello');
  const usual = await act('about');
  assert.match(usual.text, /You can close this tab\./);
  assert.equal(usual.text.split('\n').length <= 10, true);
  assert.equal(usual.apps.length, 2);

  os.files.now = { ...os.files.now, words: { mark: 'saving', sentence: 'Saving. Keep the tab open until it is.' } };
  assert.match((await act('about')).text, /Saving\. Keep the tab open/);

  os.starting.now = { ready: false, blocked: { why: 'My workspace is open in another tab of this browser.', choices: ['Take over here'] } };
  const held = await act('about');
  assert.match(held.text, /open in another tab of this browser\./);
  assert.match(held.text, /What can be chosen: “Take over here”\./);
  assert.match(held.text, /Keep the tab open/);
  assert.doesNotMatch(held.text, /Apps|Open windows|Running|`run`/);
  assert.equal(held.text.split('\n').length <= 10, true);
  assert.deepEqual([held.apps, held.windows, held.running, held.waiting, held.for_you], [[], [], [], [], ['about', 'status', 'look']]);

  // The address names a workspace that isn't in this browser, so there is no name to give.
  os.files.workspace = { id: 'gone', name: 'My workspace', missing: 'gone' };
  const gone = await act('about');
  assert.equal(gone.workspace, null);
  assert.doesNotMatch(gone.text, /This is the workspace/);
});

test('a secret that a line break cuts in two is covered, also in a line of Activity from before it was known', async () => {
  const { os, controls, do: act } = desktop();
  const key = 'sk-abcdefghijklmnopqrstuvwxyz';
  const [one, two] = [key.slice(0, 14), key.slice(14)];
  controls.handle('run', () => ({}));
  await act('run', { command: `echo ${one}\\\n${two}` }, AI);
  await act('run', { command: `true ${'x '.repeat(30)}${one}\n${two}` }, AI);
  const { program } = os.programs.start('hello');
  os.programs.print(program, `│ ${one} │\n│ ${two} │\n`);
  os.permissions.secrets.set('ai', key);
  controls.handle('read_terminal', () => ({ text: os.programs.text(program) }));
  const given = JSON.stringify([await act('list', { what: 'activity' }, AI), await act('read_terminal', { program }, AI)]);
  assert.doesNotMatch(given, /efghij|pqrstu/);
  // No line is lost, so that what counts lines still can.
  assert.equal((await act('read_terminal', { program }, AI)).text.split('\n').length, 3);
  for (const text of [`│ ${key.slice(0, 5)}`, `${key.slice(20)} │`, one, `${one}\n${two}`, `${one} │\n│ ${two}`]) {
    assert.equal((await act('wait', { program, for: 'text', text, seconds: 0 }, AI)).happened, false, text);
  }
});

test('install takes a program that runs, with a name and a command for that alone', async () => {
  const { os, controls, do: act } = desktop();
  let got;
  controls.handle('install', (input) => { got = input; return { app: 'mine', kept: false, note: 'No room.' }; });
  const { program } = os.programs.start('hello', { line: 'node x.js' });
  assert.deepEqual(await act('install', { source: `program:${program}`, name: 'Mine', command: 'node y.js' }, AI), { ok: true, app: 'mine', kept: false, note: 'No room.' });
  assert.deepEqual(got, { source: `program:${program}`, name: 'Mine', command: 'node y.js', seconds: 120 });
  await act('install', { source: `program:${program}` }, AI);
  assert.deepEqual(os.records.all('activity').map((one) => one.text), ['Installed Mine as an app', 'Installed node x.js as an app']);
  await fails(act('install', { source: 'npm:x', name: 'X' }, AI), 'bad_input', /`name` goes only with/);
  await fails(act('install', { source: 'program:' }, AI), 'bad_input', /program:ID/);
});
