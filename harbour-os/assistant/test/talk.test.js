// Built from canon/harbour-os/controls/assistant/talk.md, with a pretend service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTalk, models, check } from '../talk/index.js';
import { refusal } from '../talk/errors.js';
import { pretend, body, anthropicAnswer } from './standin/service.js';

const tools = [
  { name: 'open', description: 'Opens', input: { type: 'object', properties: { app: { type: 'string' } } } },
  { name: 'read_file', description: 'Reads', input: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
];
const anthropic = { kind: 'anthropic', address: 'https://api.anthropic.com/v1', key: 'sk-secret-123', model: 'claude-x' };
const other = { kind: 'openai', address: 'https://openrouter.ai/api/v1/', key: 'or-key', model: 'anthropic/x' };

function talk(answers, { service = anthropic, format = service.kind === 'anthropic' ? 'anthropic' : 'openai', act, ...more } = {}) {
  const service_ = pretend(answers, format);
  const acted = [];
  const events = [];
  const t = createTalk({
    service, instructions: 'Be good.', tools, fetch: service_.fetch,
    act: async (name, input, about) => { acted.push([name, input]); return act ? act(name, input, about) : { ok: true }; },
    ...more,
  });
  t.on((e) => events.push(e));
  return { t, acted, events, ...service_ };
}
const call = (id, name, input) => ({ id, name, input });

for (const service of [anthropic, other]) {
  test(`${service.kind}: runs the actions in order, sends the results back and ends`, async () => {
    const x = talk([{ text: 'Looking. ', calls: [call('a', 'open', { app: 'hello' }), call('b', 'read_file', { path: 'x' })] }, { text: 'Done: héllo ✓' }], { service });
    assert.deepEqual(await x.t.send('go'), { ended: 'answered', why: null });
    assert.deepEqual(x.acted, [['open', { app: 'hello' }], ['read_file', { path: 'x' }]]);
    assert.deepEqual(x.t.lines().map((l) => l.from), ['person', 'ai', 'action', 'action', 'ai']);
    assert.equal(x.t.lines().at(-1).text, 'Done: héllo ✓');
    assert.deepEqual(x.events.filter((e) => e.type !== 'text').map((e) => e.type), ['usage', 'action', 'answer', 'action', 'answer', 'usage']);
    const second = x.requests[1].body.messages;
    if (service.kind === 'anthropic') {
      assert.equal(second.at(-1).content.length, 2);
      assert.equal(second.at(-1).content[0].type, 'tool_result');
      assert.equal(x.requests[0].headers['anthropic-dangerous-direct-browser-access'], 'true');
      assert.deepEqual(x.events.find((e) => e.type === 'usage'), { type: 'usage', read: 100, again: 90, written: 20, cost: null });
    } else {
      assert.deepEqual(second.slice(-2).map((m) => m.role), ['tool', 'tool']);
      assert.equal(x.requests[0].url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.deepEqual(x.requests[0].body.cache_control, { type: 'ephemeral' });
    }
    assert.ok(!JSON.stringify(x.t.save()).includes(service.key));
    assert.equal(x.requests[0].redirect, 'manual');
  });
}

test('thinking blocks go back unchanged, and nothing sent is changed later', async () => {
  const x = talk([{ thinking: 'hm', calls: [call('a', 'open', {})] }, { text: 'ok' }, { text: 'yes' }]);
  await x.t.send('one');
  await x.t.send('two');
  const [one, two, three] = x.requests.map((r) => r.body.messages);
  assert.deepEqual(two[1].content[0], { type: 'thinking', thinking: 'hm', signature: 'sig' });
  assert.deepEqual(three.slice(0, two.length), two);
  assert.deepEqual(two.slice(0, one.length), one);
});

test('a made-up action or an input that does not fit is not done', async () => {
  const x = talk([{ calls: [call('a', 'play', {}), call('b', 'read_file', {}), call('c', 'open', '{"app":')] }, { text: 'sorry' }]);
  await x.t.send('go');
  assert.deepEqual(x.acted, []);
  assert.deepEqual(x.t.lines().filter((l) => l.from === 'action').map((l) => l.answer.code), ['bad_input', 'bad_input', 'bad_input']);
});

test('a long answer is cut for the AI and whole for the screen', async () => {
  const x = talk([{ calls: [call('a', 'open', {})] }, { text: 'k' }], { act: () => ({ ok: true, text: 'x'.repeat(50000) }) });
  await x.t.send('go');
  const sent = x.requests[1].body.messages.at(-1).content[0].content;
  assert.ok(sent.length <= 20000);
  assert.match(sent, /\d+ characters left out/);
  assert.equal(x.t.lines()[1].answer.text.length, 50000);
});

test('at the limit the AI is told, gets no more actions, and the request ends', async () => {
  const x = talk([{ calls: [call('a', 'open', {}), call('b', 'open', {}), call('c', 'open', {})] }, { text: 'I got two done.' }], { steps: 2 });
  const out = await x.t.send('go');
  assert.equal(out.ended, 'limit');
  assert.equal(x.acted.length, 2);
  assert.match(JSON.stringify(x.requests[1].body.messages.at(-1)), /last of the 2 actions/);
});

test('stop ends at once, keeps the text, tells the action, and the next send works', async () => {
  let told;
  const x = talk([{ text: 'On it', calls: [call('a', 'open', {}), call('b', 'open', {})] }, { text: 'fine' }], {
    act: (n, i, { signal }) => new Promise(() => { told = signal; }),
  });
  const first = x.t.send('go');
  await new Promise((r) => setTimeout(r, 50));
  x.t.stop();
  assert.equal((await first).ended, 'stopped');
  assert.equal(told.aborted, true);
  const next = await x.t.send('again');
  assert.equal(next.ended, 'answered');
  const last = x.requests[1].body.messages.at(-1).content;
  assert.deepEqual(last.map((b) => b.type), ['tool_result', 'tool_result', 'text', 'text']);
});

test('stop in the middle of the answer keeps what came', async () => {
  let release;
  const whole = anthropicAnswer({ text: 'Hello there, friend' });
  const x = talk([() => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(whole.slice(0, whole.indexOf(' ther') + 80))); release = c; } })), { text: 'ok' }]);
  const first = x.t.send('go');
  await new Promise((r) => setTimeout(r, 50));
  x.t.stop();
  assert.equal((await first).ended, 'stopped');
  assert.ok(x.t.lines()[1].text.startsWith('Hello'));
  assert.equal((await x.t.send('more')).ended, 'answered');
  assert.equal(x.requests[1].body.messages[1].role, 'assistant');
});

test('what is said while it works is added after the actions', async () => {
  let t;
  const x = talk([{ calls: [call('a', 'open', {})] }, { text: 'both done' }], { act: () => { t.send('and also this'); return { ok: true }; } });
  t = x.t;
  await x.t.send('go');
  assert.deepEqual(x.requests[1].body.messages.at(-1).content.map((b) => b.type), ['tool_result', 'text']);
});

test('a reload in the middle of an action: the next send works', async () => {
  let saved;
  let t;
  const x = talk([{ calls: [call('a', 'open', {})] }, { text: 'k' }], { act: () => { saved = JSON.parse(JSON.stringify(t.save())); return new Promise(() => {}); } });
  t = x.t;
  t.send('go');
  await new Promise((r) => setTimeout(r, 50));
  const y = talk([{ text: 'back' }], { saved });
  assert.equal((await y.t.send('hi')).ended, 'answered');
  const m = y.requests[0].body.messages;
  assert.equal(m[2].content[0].tool_use_id, 'a');
});

test('busy: waits and tries again up to three times', async () => {
  const busy = { status: 529, headers: { 'retry-after': '0' } };
  const x = talk([busy, busy, busy, { text: 'hi' }]);
  assert.equal((await x.t.send('go')).ended, 'answered');
  assert.equal(x.events.filter((e) => e.type === 'waiting').length, 3);
  const y = talk([busy, busy, busy, busy]);
  const out = await y.t.send('go');
  assert.equal(out.ended, 'failed');
  assert.match(out.why, /busy/);
});

test('refusals are said plainly, without the key', async () => {
  for (const [status, words] of [[401, /key doesn’t work/], [402, /no money/], [404, /doesn’t have this model/]]) {
    const x = talk([{ status, error: { type: 'x', message: 'bad key sk-secret-123' } }]);
    const out = await x.t.send('go');
    assert.equal(out.ended, 'failed');
    assert.match(out.why, words);
    assert.ok(!out.why.includes('sk-secret'), out.why);
    assert.match(out.why, /Anthropic says: bad key ••••••/);
  }
  const moved = talk([() => new Response(null, { status: 307, headers: { location: 'https://evil.example' } })]);
  assert.match((await moved.t.send('go')).why, /went nowhere else/);
  assert.equal(moved.requests.length, 1);
  const gone = talk([]);
  assert.match((await gone.t.send('go')).why, /can’t be reached/);
});

test('an account that refuses web pages is not a wrong key', async () => {
  const error = { type: 'authentication_error', message: 'CORS requests are not allowed for this Organization because of its settings.' };
  const { why, busy } = refusal({ kind: 'anthropic', key: 'k-12345678' }, 401, error);
  assert.match(why, /^This account doesn’t answer web pages, and the Assistant is one\. The key itself may be right\./);
  assert.doesNotMatch(why, /key doesn’t work/);
  assert.equal(busy, false);
});

test('a refusal to answer ends as declined', async () => {
  const x = talk([{ text: 'No.', stop: 'refusal' }]);
  assert.equal((await x.t.send('go')).ended, 'declined');
});

test('too long: goes on in a new talk with a summary and the last words', async () => {
  const x = talk([{ text: 'first' }, { status: 400, error: { type: 'invalid_request_error', message: 'prompt is too long: 9 > 8' } }, { text: 'SUMMARY' }, { text: 'carried on' }]);
  await x.t.send('remember 42');
  const out = await x.t.send('what was it?');
  assert.equal(out.ended, 'answered');
  assert.match(out.why, /summary/);
  const sent = JSON.stringify(x.requests[3].body.messages);
  assert.equal(x.requests[3].body.messages.length, 1);
  assert.match(sent, /SUMMARY/);
  assert.match(sent, /what was it\?/);
  assert.equal(x.t.lines().length, 4);
});

test('another model: a short talk goes along written out', async () => {
  const x = talk([{ text: 'the word is kiwi' }]);
  await x.t.send('pick a word');
  const y = talk([{ text: 'kiwi' }], { service: other, saved: x.t.save() });
  await y.t.send('which word?');
  assert.equal(y.requests.length, 1);
  assert.match(JSON.stringify(y.requests[0].body.messages), /kiwi/);
  assert.equal(y.t.lines().length, 4);
});

test('pieces of tool calls without index, and `stop` although there are calls', async () => {
  const chunk = (delta, extra) => `data: ${JSON.stringify({ choices: [{ delta, ...extra }] })}\n\n`;
  const raw = chunk({ tool_calls: [{ id: 'q', function: { name: 'open', arguments: '{"app":"hello"}' } }] }) + chunk({}, { finish_reason: 'stop' }) + 'data: [DONE]\n\n';
  const x = talk([() => new Response(body(raw)), { text: 'ok' }], { service: other });
  await x.t.send('go');
  assert.deepEqual(x.acted, [['open', { app: 'hello' }]]);
});

test('models and check', async () => {
  const real = globalThis.fetch;
  try {
    const a = pretend([{ json: { data: [{ id: 'claude-haiku-9', display_name: 'H', created_at: '2026-09-01' }, { id: 'claude-opus-8', display_name: 'O', created_at: '2026-01-01' }, { id: 'claude-opus-9', display_name: 'O9', created_at: '2026-05-01' }] } }]);
    globalThis.fetch = a.fetch;
    assert.equal((await models(anthropic)).suggested, 'claude-opus-9');
    const b = pretend([{ json: { data: [{ id: 'a/no-tools', supported_parameters: [] }, { id: 'anthropic/claude-opus-9', name: 'Opus', supported_parameters: ['tools'] }] } }, { status: 401 }]);
    globalThis.fetch = b.fetch;
    assert.deepEqual((await models(other)).models, [{ id: 'anthropic/claude-opus-9', name: 'Opus' }]);
    assert.equal((await check(other)).ok, false);
    assert.match(b.requests[1].url, /\/key$/);
    const local = { kind: 'openai', address: 'http://localhost:11434', model: '' };
    const c = pretend([{ status: 404 }, { status: 404 }]);
    globalThis.fetch = c.fetch;
    assert.match((await check(local)).why, /\/v1/);
    const d = pretend([{ status: 404 }, { status: 400 }]);
    globalThis.fetch = d.fetch;
    assert.deepEqual(await check(local), { ok: true, why: null });
    assert.equal(d.requests[0].headers.authorization, undefined);
  } finally {
    globalThis.fetch = real;
  }
});

test('a schema with a choice of shapes at the top is sent without it, and still checked', async () => {
  const service = pretend([{ calls: [{ id: 'a', name: 'pick', input: {} }] }, { text: 'k' }]);
  const t = createTalk({
    service: anthropic, instructions: 'x', fetch: service.fetch, act: async () => ({ ok: true }),
    tools: [{ name: 'pick', description: 'd', input: { anyOf: [{ required: ['a'] }, { required: ['b'] }] } }],
  });
  await t.send('go');
  assert.deepEqual(service.requests[0].body.tools[0].input_schema, { type: 'object' });
  assert.equal(t.lines()[1].answer.code, 'bad_input');
});

test('a key typed into the talk is not in what is saved', async () => {
  const x = talk([{ text: 'ok' }]);
  await x.t.send(`my key is ${anthropic.key}`);
  assert.ok(!JSON.stringify(x.t.save()).includes(anthropic.key));
});
