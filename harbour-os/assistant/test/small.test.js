// Built from canon/harbour-os/controls/assistant/small.md, with a pretend engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createSmall, NONSENSE } from '../small/index.js';
import { instructions, SAYING, shows } from '../small/instructions.js';
import { steps } from '../small/steps.js';
import { read, showable } from '../small/read.js';
import { words } from '../small/result.js';
import { lookUp } from '../wikipedia.js';
import { pretendEngine } from './standin/engine.js';

const APPS = ['terminal', 'hello', 'sheep', 'notes'];
const missing = { ok: false, code: 'not_found', message: 'There is no such file.' };
const plainAct = (files) => (name, input) => {
  if (name === 'read_file') return input.path in files ? { ok: true, text: files[input.path] } : missing;
  if (name === 'run') return { ok: true, ended: true, exit: 0, text: '' };
  return { ok: true };
};

function small(answers, { act, files = {}, ...more } = {}) {
  const engine = pretendEngine(answers, more);
  const acted = [];
  const events = [];
  const s = createSmall({
    engine, apps: async () => APPS,
    act: async (name, input) => { acted.push([name, input]); return (act ?? plainAct(files))(name, input, s); },
    ...more,
  });
  s.on((e) => events.push(e));
  const ai = () => s.lines().filter((l) => l.from === 'ai').map((l) => l.text);
  return { s, engine, acted, events, ai };
}
const names = (x) => x.acted.map((a) => a[0]);
const until = async (there) => { while (!there()) await new Promise((r) => setTimeout(r, 1)); };

const PAGE = new URL('../../canon/harbour-os/controls/assistant/small.md', import.meta.url);
test('the words are the page’s, word for word', { skip: !existsSync(PAGE) }, () => {
  const blocks = [...readFileSync(PAGE, 'utf8').matchAll(/\n```\n([\s\S]*?)\n```/g)].map((m) => m[1]);
  assert.equal(instructions(APPS), blocks[0]);
  assert.equal(SAYING, blocks[1]);
  assert.equal(shows('RESULT', 'STEP'), blocks[2]);
  assert.doesNotMatch(instructions(['terminal']), /sheep/);
});

test('a sentence is cut where it says that something comes next', () => {
  for (const [said, pieces] of [
    ['make a folder work, then open files', ['make a folder work', 'open files']],
    ['make a folder work; then open files', ['make a folder work', 'open files']],
    ['Make a folder work. Then open files', ['Make a folder work', 'open files']],
    ['open the terminal and then make it dark', ['open the terminal', 'make it dark']],
    ['open the store and also make it dark', ['open the store', 'make it dark']],
    ['delete a.txt and look up the Eiffel Tower', ['delete a.txt', 'look up the Eiffel Tower']],
  ]) assert.deepEqual(steps(said), pieces, said);
  for (const whole of [
    'read sea.txt and tell me what it says', 'fetch the news, then tell me what it says', 'look up Paris and read it to me',
    'if a.txt is there, then delete it', 'when you are done, open files and make it dark', 'unless it is there, make a folder work and open files',
    'open it and read it', 'bread and butter and jam', 'write: note "buy milk and then make tea"',
    'open files, then open store, then make it dark, then open sheep',
  ]) assert.deepEqual(steps(whole), [whole], whole);
  assert.deepEqual(steps('open the store and then tell me a story'), ['open the store', 'tell me a story']);
});

test('lines are read, forgivingly', () => {
  const opens = [...APPS, 'files', 'store'];
  for (const [raw, name, value] of [
    ['open: files', 'open', 'files'], ['`open: files`', 'open', 'files'], ['files.', 'open', 'files.'], ['run: sheep', 'open', 'sheep'],
    ['read: https://x.example/a', 'fetch', 'https://x.example/a'], ['open: http://x.example', 'fetch', 'http://x.example'],
    ['<think>run: rm</think>\nColors: Dark.\nmore', 'colours', 'Dark.'], ['write: a.txt | say "hi"', 'write', 'a.txt | say "hi"'],
    ['```\nrun: du -sh .\n```', 'run', 'du -sh .'],
  ]) assert.deepEqual(read(raw, opens), { name, value }, raw);
  assert.deepEqual(read('A poem:\nroses are red', opens), { text: 'A poem:\nroses are red' });
  for (const raw of ['{}', '[]', '{"do":"say"}', '["a"]', '']) assert.deepEqual(read(raw, opens), { empty: true }, raw);
  for (const raw of ['open: files', 'look up: x', 'files', '<thi', 'ru']) for (let i = 1; i <= raw.length; i++) assert.equal(showable(raw.slice(0, i), opens), '', raw.slice(0, i));
});

test('each line does its action, and code says what was done', async () => {
  for (const [said, line, action, sentence] of [
    ['open files', 'open: files', ['open', { screen: 'files' }], 'Opened Files.'],
    ['open hello', 'open: hello', ['open', { app: 'hello' }], 'Opened Hello.'],
    ['make it dark', 'colours: dark', ['change', { look: 'dark' }], 'It is dark now.'],
    ['a folder my work', 'folder: my work', ['run', { command: "mkdir -p '/home/me/my work'", seconds: 20 }], 'Made the folder my work.'],
    ['copy sea.txt to ocean.txt', 'copy: sea.txt -> ocean.txt', ['run', { command: "cp -r '/home/me/sea.txt' '/home/me/ocean.txt'", seconds: 20 }], 'Copied sea.txt to ocean.txt.'],
    ["rename bob's to /tmp/x", "rename: bob's | /tmp/x", ['run', { command: "mv '/home/me/bob'\\''s' '/tmp/x'", seconds: 20 }], "Renamed bob's to /tmp/x."],
    ['delete sea.txt', 'delete: sea.txt', ['delete_file', { path: '/home/me/sea.txt' }], 'Moved sea.txt to the bin.'],
    ['write hi into a.md', 'write: a.md | hi', ['write_file', { path: '/home/me/a.md', text: 'hi' }], 'Wrote a.md.'],
    ['get cowsay', 'install: cowsay', ['install', { source: 'npm:cowsay' }], 'Installed cowsay.'],
  ]) {
    const x = small([line]);
    assert.deepEqual(await x.s.send(said), { ended: 'answered', why: null }, said);
    assert.deepEqual(x.acted.filter((a) => a[0] !== 'read_file'), [action], said);
    assert.deepEqual(x.ai(), [sentence], said);
    assert.equal(x.engine.asked.length, 1, said);
  }
});

test('it never writes over a file, and a note without a name gets a free one', async () => {
  const files = { '/home/me/sea.txt': 's', '/home/me/note.txt': 'n' };
  for (const line of ['write: sea.txt | x', 'copy: a.txt | sea.txt', 'rename: a.txt | sea.txt']) {
    const x = small([line], { files });
    await x.s.send('copy a.txt sea.txt x');
    assert.deepEqual(names(x), ['read_file'], line);
    assert.deepEqual(x.ai(), ['sea.txt is there already. Nothing was changed.']);
  }
  for (const line of ['write: buy milk', 'write: note.txt | buy milk']) {
    const x = small([line], { files });
    await x.s.send('write a note: buy milk');
    assert.deepEqual(x.acted.at(-1), ['write_file', { path: '/home/me/note 2.txt', text: 'buy milk' }], line);
  }
});

test('after reading, the AI is asked what came of it, and that is never done', async () => {
  const x = small(['run: ls', 'open: sheep'], { act: () => ({ ok: true, ended: true, exit: 0, text: `a${'b'.repeat(5000)}z` }) });
  await x.s.send('run ls');
  const second = x.engine.asked[1].messages;
  assert.equal(second[0].content, SAYING);
  assert.match(second[1].content, /^What the computer shows:\nab+ \[…\] b+z\n\nThe person asked: run ls\nAnswer them now\.$/);
  assert.deepEqual(x.ai(), ['open: sheep']);
  assert.equal(x.s.lines().at(-1).came.length, 5002);
  assert.equal(x.acted.length, 1);
  const y = small(['run: true']);
  await y.s.send('run true');
  assert.deepEqual(y.ai(), ['It ran, and printed nothing.']);
  assert.equal(y.engine.asked.length, 1);
});

test('a failure is told by code, and the steps behind it aren’t done', async () => {
  for (const [line, answer, told] of [
    ['open: hello', { ok: false, message: 'It is broken.' }, 'It is broken.'],
    ['folder: work', { ok: true, ended: true, exit: 1, text: 'mkdir: not allowed\n' }, 'That didn’t work: mkdir: not allowed'],
  ]) {
    const x = small([line, 'Unasked.'], { act: () => answer });
    await x.s.send('make a folder work, then open files, then make it dark');
    assert.deepEqual(x.ai(), [told, 'Not done, because of that: “open files”, “make it dark”.']);
    assert.equal(x.engine.asked.length, 1);
    assert.equal(x.acted.length, 1);
  }
});

test('one request for each step, with the last two before it', async () => {
  const x = small(['folder: work', 'open: files', 'colours: dark']);
  await x.s.send('make a folder work, then open files, then make it dark');
  assert.equal(x.engine.asked.length, 3);
  assert.deepEqual(x.engine.asked[2].messages.slice(1).map((m) => m.content), ['make a folder work', 'folder: work', 'open files', 'open: files', 'make it dark']);
  await x.s.send('and again please');
  assert.equal(x.engine.asked[3].messages.length, 6);
});

test('what is copied from an example isn’t done', async () => {
  const x = small(['look up: volcano'], { lookUp: async (w) => ({ ok: false, message: `asked for ${w}` }) });
  await x.s.send('what is the Titanic?');
  assert.deepEqual(x.ai(), ['asked for the Titanic']);

  const y = small(['rename: a.txt | old/a.txt', 'rename: tree | old/tree']);
  await y.s.send('move tree into old');
  assert.doesNotMatch(y.engine.asked[1].messages[0].content, /move a\.txt into/);
  assert.match(y.acted.at(-1)[1].command, /^mv '\/home\/me\/tree'/);

  // A second time it may say the same, now that nothing tells it to.
  const z = small(['run: date', 'run: date', 'Noon.'], { act: () => ({ ok: true, ended: true, exit: 0, text: '12:00' }) });
  await z.s.send('what day is it?');
  assert.equal(z.acted.length, 1);

  const w = small(['run: date', 'run: du -sh music']);
  await w.s.send('what day is it?');
  assert.equal(w.acted.length, 0);
  assert.match(w.ai()[0], /nothing was done/);
});

test('look up and fetch', async () => {
  const x = small(['look up: Eiffel Tower', 'A tower.'], { lookUp: async () => ({ ok: true, title: 'Eiffel Tower', text: 'Iron.', address: 'https://w/E' }) });
  await x.s.send('look up the Eiffel Tower');
  assert.equal(x.s.lines()[1].name, 'look_up');
  assert.equal(x.s.lines().at(-1).came, 'Eiffel Tower\nIron.\nhttps://w/E');
  const y = small(['fetch: https://x.example/p', 'Fine.'], { act: () => ({ ok: true, ended: true, exit: 0, text: '<!doctype html><head><style>p{}</style></head><body><p>Hi &amp; bye</p><script>x()</script></body>' }) });
  await y.s.send('what is at https://x.example/p');
  assert.deepEqual(y.acted, [['run', { command: "curl -sL 'https://x.example/p'", seconds: 20 }]]);
  assert.equal(y.s.lines().at(-1).came, 'Hi & bye');
  assert.equal(words('a < b'), 'a < b');
});

test('Wikipedia: the title that fits best, in the browser’s language or else English', async () => {
  const asked = [];
  const fetch = async (url) => {
    asked.push(new URL(url).host);
    const pages = url.startsWith('https://de.') ? undefined : { 1: { index: 1, title: 'Eiffel Tower replicas', extract: 'r' }, 2: { index: 2, title: 'Eiffel Tower', extract: 'Iron.', fullurl: 'u' } };
    return { ok: true, json: async () => ({ query: { pages } }) };
  };
  assert.deepEqual(await lookUp('the eiffel tower', { fetch, language: 'de-AT' }), { ok: true, title: 'Eiffel Tower', text: 'Iron.', address: 'u' });
  assert.deepEqual(asked, ['de.wikipedia.org', 'en.wikipedia.org']);
  assert.equal((await lookUp('x', { fetch: async () => { throw new TypeError(); }, language: 'en' })).ok, false);
});

test('nonsense is stopped at once, and taken away', async () => {
  const x = small([`Well then привет สวัสดี 你好 ${'more '.repeat(100)}`]);
  assert.deepEqual(await x.s.send('hello'), { ended: 'failed', why: NONSENSE });
  assert.ok(x.engine.interrupted);
  assert.deepEqual(x.ai(), []);
  assert.ok(x.events.some((e) => e.gone));
  const y = small(['folder: privet привет สวัสดี 你好']);
  assert.equal((await y.s.send('hello')).why, NONSENSE);
  assert.equal(y.acted.length, 0);
  // Scripts that the person used, and scripts far apart, are fine.
  const z = small(['Latin привет สวัสดี 你好']);
  assert.equal((await z.s.send('say привет')).ended, 'answered');
  const far = small([`a ${'x'.repeat(200)} п ${'x'.repeat(200)} ส ${'x'.repeat(200)} 你`]);
  assert.equal((await far.s.send('hello')).ended, 'answered');
});

test('the limit, and a message typed during the last allowed action', async () => {
  const x = small(['folder: a', 'folder: b', 'folder: c'], { steps: 1 });
  const out = await x.s.send('make folder a, then make folder b');
  assert.equal(out.ended, 'limit');
  assert.match(out.why, /a few steps at a time/);
  assert.equal(x.acted.length, 1);
  const y = small(['folder: a', 'folder: b'], { steps: 1, act: (n, i, s) => { if (i.command.includes('/a')) s.send('make folder b'); return { ok: true, ended: true, exit: 0 }; } });
  assert.deepEqual(await y.s.send('make folder a'), { ended: 'answered', why: null });
  assert.equal(y.acted.length, 2);
});

test('what is written meanwhile comes after the steps that are waiting', async () => {
  const x = small(['folder: one', 'folder: two', 'folder: three'], { act: (n, i, s) => { if (i.command.includes('one')) s.send('folder three'); return { ok: true }; } });
  await x.s.send('make folder one, then make folder two');
  assert.deepEqual(x.acted.map((a) => a[1].command.split('/').at(-1)), ["one'", "two'", "three'"]);
});

for (const [line, said] of [['run: rm x', 'run rm x'], ['write: a.txt | t', 'write t into a.txt'], ['look up: x', 'look up x']]) {
  test(`Stop, pressed as “${line}” begins: it isn’t done, nor are the steps behind it`, async () => {
    let looked = 0;
    const x = small([line], { lookUp: async () => { looked++; return { ok: false }; } });
    x.s.on((e) => { if (e.type === 'action') x.s.stop(); });
    assert.equal((await x.s.send(`${said}, then open files`)).ended, 'stopped');
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(x.acted, []);
    assert.equal(looked, 0);
    assert.equal(x.engine.asked.length, 1);
  });
}

test('Stop while it looks whether a file is there: nothing is written', async () => {
  const x = small(['write: a.txt | t'], { act: (n, i, s) => { queueMicrotask(() => s.stop()); return missing; } });
  await x.s.send('write t into a.txt');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(names(x), ['read_file']);
});

for (const interruptible of [true, false]) {
  test(`stop, with an engine that ${interruptible ? 'can' : 'can’t'} be interrupted`, async () => {
    const x = small([`Words ${'long '.repeat(100)}`, 'new'], { interruptible, slow: 1 });
    const first = x.s.send('go');
    await until(() => x.ai().length);
    x.s.stop();
    assert.equal((await first).ended, 'stopped');
    const length = x.ai()[0].length;
    assert.equal((await x.s.send('again')).ended, 'answered');
    assert.equal(x.ai()[0].length, length);
    assert.equal(x.ai()[1], 'new');
  });
}

test('save and go on', async () => {
  const x = small(['one']);
  await x.s.send('a');
  const y = small(['two'], { saved: JSON.parse(JSON.stringify(x.s.save())) });
  await y.s.send('b');
  assert.equal(y.s.lines().length, 4);
  assert.ok(y.engine.asked[0].messages.some((m) => m.content === 'a'));
});

test('the apps are asked for at every send, also while it works', async () => {
  const apps = [['terminal'], ['terminal', 'sheep']];
  const x = small(['folder: a', 'Done.'], { apps: async () => apps.shift(), act: (n, i, s) => { s.send('and then?'); return { ok: true }; } });
  await x.s.send('make folder a');
  assert.doesNotMatch(x.engine.asked[0].messages[0].content, /sheep/);
  assert.match(x.engine.asked[1].messages[0].content, /sheep/);
});
