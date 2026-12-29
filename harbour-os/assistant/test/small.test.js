// Built from canon/harbour-os/controls/assistant/small.md, with a pretend engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSmall } from '../small/index.js';
import { read, saying } from '../small/read.js';
import { pretendEngine } from './standin/engine.js';

function small(answers, { act, ...more } = {}) {
  const engine = pretendEngine(answers, more);
  const acted = [];
  const events = [];
  const s = createSmall({
    engine, apps: async () => ['terminal', 'hello', 'sheep'],
    act: async (name, input) => { acted.push([name, input]); return act ? act(name, input) : name === 'read_file' ? { ok: false, code: 'not_found', message: 'no file' } : { ok: true }; },
    ...more,
  });
  s.on((e) => events.push(e));
  const said = () => events.filter((e) => e.type === 'text').map((e) => e.text).join('');
  return { s, engine, acted, events, said };
}

test('all the forms are understood', () => {
  const say = { actions: [{ name: 'say', input: { text: 'Hi' } }] };
  for (const raw of ['{"do": "say", "input": {"text": "Hi"}}', '{"do": "say", "text": "Hi"}', '{"say": {"text": "Hi"}}', '{"say": "Hi"}',
    '{"do": "say", "input": {"text": "Hi"}}}', '{{"do": "say", "input": {"text": "Hi"}}', '```json\n{"say": "Hi"}\n```', 'Sure! {"say": "Hi"} There.',
    '<think>{"do":"run"}</think>{"say": "Hi"}', '{"do":"say","input":{"text":"Hi"}']) assert.deepEqual(read(raw), say, raw);
  assert.equal(read('{"do":"open","input":{"app":"hello"}} {"say":"Hi"}').actions.length, 2);
  assert.deepEqual(read('Just words.'), { text: 'Just words.' });
  assert.deepEqual(read('Set ${HOME} first.'), { text: 'Set ${HOME} first.' });
  assert.deepEqual(read('{do: say, text: Hi}'), { broken: true });
});

test('what is being said shows as it comes, and never JSON', () => {
  const whole = '{"do": "say", "input": {"text": "a \\"b\\"\\n\\u00e9"}}';
  let last = '';
  for (let i = 1; i <= whole.length; i++) {
    const now = saying(whole.slice(0, i));
    assert.ok(now.startsWith(last), `${now} after ${last}`);
    last = now;
  }
  assert.equal(last, 'a "b"\né');
  assert.equal(saying('{"say": "Hey'), 'Hey');
  assert.equal(saying('{"say": {"text": "Hey'), 'Hey');
});

test('an action, its answer, then say', async () => {
  const x = small(['{"do":"run","input":{"command":"ls"}}', '{"do":"say","input":{"text":"Here they are."}}']);
  assert.deepEqual(await x.s.send('list'), { ended: 'answered', why: null });
  assert.deepEqual(x.acted, [['run', { command: 'ls', seconds: 20 }]]);
  assert.equal(x.said(), 'Here they are.');
  assert.match(x.engine.asked[1].messages.at(-1).content, /^Answer: \{"ok":true\}/);
  assert.match(x.engine.asked[0].messages[0].content, /"terminal" \| "hello" \| "sheep"} opens an app\. "sheep" is a game\./);
  assert.deepEqual(x.engine.asked[0].extra_body, { enable_thinking: false });
});

test('it never writes over a file', async () => {
  const x = small(['{"do":"write_file","input":{"path":" /home/me/a.txt ","text":"b.txt"}}', '{"say":"Renamed!"}'], { act: () => ({ ok: true, text: 'old' }) });
  await x.s.send('rename');
  assert.deepEqual(x.acted, [['read_file', { path: '/home/me/a.txt' }]]);
  assert.match(x.s.lines().at(-1).text, /there already/);
  assert.equal(x.s.lines().filter((l) => l.from === 'action').length, 1);
  const y = small(['{"do":"write_file","input":{"path":"/home/me/new","text":"t"}}']);
  await y.s.send('write');
  assert.deepEqual(y.acted.map((a) => a[0]), ['read_file', 'write_file']);
});

test('the same failing action is not done twice, and the truth is the last line', async () => {
  const again = '{"do":"open","input":{"app":"nope"}}';
  const x = small([again, again]);
  assert.equal((await x.s.send('open nope')).ended, 'answered');
  assert.equal(x.s.lines().filter((l) => l.from === 'action').length, 1);
  assert.match(x.s.lines().at(-1).text, /no app called `nope`/);
  assert.equal(x.engine.asked.length, 2);
});

test('stops after the 8th action', async () => {
  const x = small(Array.from({ length: 20 }, (_, i) => `{"do":"run","input":{"command":"echo ${i}"}}`));
  const out = await x.s.send('go');
  assert.equal(out.ended, 'limit');
  assert.match(out.why, /one or two steps/);
  assert.equal(x.acted.length, 8);
  assert.equal(x.engine.asked.length, 8);
});

test('old messages go first, the current request stays whole, answers are cut', async () => {
  const x = small([], { act: () => ({ ok: true, text: 'z'.repeat(9000) }) });
  for (let i = 0; i < 4; i++) await x.s.send(`word${i} ${'y'.repeat(2500)}`);
  const m = x.engine.asked.at(-1).messages;
  assert.ok(m.reduce((n, a) => n + a.content.length, 0) <= 9000);
  assert.match(m.at(-1).content, /^word3/);
  assert.equal(m[1].role, 'user');
  x.engine.asked.length = 0;
});

for (const interruptible of [true, false]) {
  test(`stop, with an engine that ${interruptible ? 'can' : 'can’t'} be interrupted`, async () => {
    const x = small([`{"say":"${'long '.repeat(200)}"}`, '{"say":"new"}'], { interruptible, slow: 2 });
    const first = x.s.send('go');
    // As soon as it has said something, however long that takes here.
    while (!x.said().length) await new Promise((r) => setTimeout(r, 1));
    x.s.stop();
    assert.equal((await first).ended, 'stopped');
    const length = x.said().length;
    assert.ok(length > 0);
    assert.equal((await x.s.send('again')).ended, 'answered');
    assert.equal(x.said().slice(length), 'new');
  });
}

test('save and go on', async () => {
  const x = small(['{"say":"one"}']);
  await x.s.send('a');
  const y = small([], { saved: JSON.parse(JSON.stringify(x.s.save())) });
  await y.s.send('b');
  assert.equal(y.s.lines().length, 4);
  assert.ok(y.engine.asked[0].messages.some((m) => m.content === 'a'));
});

test('the apps are asked for at every send, also while it works', async () => {
  const apps = [['terminal'], ['terminal', 'sheep']];
  const told = [];
  let talk;
  const answers = ['{"do": "run", "input": {"command": "ls"}}', '{"say": "Done."}'];
  const engine = { chat: { completions: { create: async ({ messages }) => {
    told.push(messages[0].content);
    const content = answers.shift();
    return (async function* () { yield { choices: [{ delta: { content } }] }; })();
  } } } };
  talk = createSmall({ engine, apps: async () => apps.shift(), act: async () => { talk.send('and then?'); return { ok: true }; } });
  await talk.send('list');
  assert.doesNotMatch(told[0], /sheep/);
  assert.match(told[1], /sheep/);
});
