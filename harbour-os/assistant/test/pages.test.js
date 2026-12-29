// Cases in which the talk and the small AI once weren't as their pages say. Real requests, to a server on this computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createTalk, check } from '../talk/index.js';
import { misfit } from '../talk/fit.js';
import { createSmall } from '../small/index.js';
import { read } from '../small/read.js';
import { createSession } from '../session.js';
import { standinOs } from './standin/os.js';
import { pretendEngine } from './standin/engine.js';

/** A server that answers with `answer(method, path, request)`: `[status, body, type]`. */
async function serve(t, answer) {
  const server = createServer((request, response) => {
    request.resume().on('end', () => {
      const [status, body, type = 'application/json'] = answer(request.method, request.url, request);
      response.writeHead(status, { 'content-type': type }).end(typeof body === 'string' ? body : JSON.stringify(body));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}/v1`;
}

const LIST = { data: [{ id: 'm' }] };
const PAGE = [200, '<!doctype html><p>Hello', 'text/html'];
/** An address whose list is `list` and which answers a talk with `talk`. */
const cases = [
  ['an open list and a refused key', [200, LIST], [401, { error: { message: 'bad key' } }], /key doesn’t work/],
  ['a refused key said with 400', [200, LIST], [400, { error: { message: 'API key not valid. Please pass a valid one.' } }], /key doesn’t work/],
  ['no money', [200, LIST], [402, { error: 'pay' }], /no money/],
  ['a web page for everything', PAGE, PAGE, /web page/],
  ['a web page instead of the list', PAGE, [404, 'no', 'text/plain'], /web page/],
  ['a web page where the talk goes', [404, {}], PAGE, /web page/],
  ['a list, but nowhere to talk', [200, LIST], [404, { detail: 'Not Found' }], /no AI at that address/],
  ['words that are no AI', [404, 'x'], [200, 'Welcome', 'text/plain'], /not an AI/],
  ['nothing behind it', [200, LIST], [502, 'Bad gateway', 'text/plain'], /busy or has a problem/],
  ['complains about the empty request', [200, LIST], [400, { error: { message: 'missing required field: max_tokens' } }], null],
  ['FastAPI’s complaint', [404, {}], [422, { detail: [{ msg: 'field required' }] }], null],
  ['an older llama.cpp', [200, LIST], [500, { error: { message: 'key \'messages\' not found' } }], null],
  ['404 for a model it hasn’t got', [200, LIST], [404, { error: { message: 'model "" not found' } }], null],
];
for (const [name, list, talk, why] of cases) {
  for (const kind of ['openai', 'anthropic']) {
    test(`check, ${kind}: ${name}`, async (t) => {
      const address = await serve(t, (method) => method === 'GET' ? list : talk);
      const got = await check({ kind, address, key: 'sk-pretend-key', model: 'm' });
      if (why) assert.match(got.why ?? '', why);
      assert.equal(got.ok, !why, got.why);
    });
  }
}

test('an input beyond what the action allows isn’t done', () => {
  const no = (schema, value) => assert.ok(misfit(schema, value), JSON.stringify([schema, value]));
  const yes = (schema, value) => assert.equal(misfit(schema, value), null, JSON.stringify([schema, value]));
  no({ maxLength: 2 }, 'abc'); yes({ maxLength: 2 }, '😀😀'); no({ minLength: 2 }, 'a');
  no({ pattern: '^a+$' }, 'ab'); yes({ pattern: 'a' }, 'bab'); yes({ pattern: '^a\\-b$' }, 'a-b');
  no({ minimum: 1 }, 0); no({ maximum: 9 }, 10); yes({ minimum: 1, maximum: 9 }, 9);
  no({ exclusiveMinimum: 1 }, 1); no({ exclusiveMaximum: 9 }, 9); no({ maximum: 9, exclusiveMaximum: true }, 9);
  no({ multipleOf: 5 }, 7); yes({ multipleOf: 0.1 }, 0.3);
  no({ minItems: 2 }, [1]); no({ maxItems: 1 }, [1, 2]); no({ uniqueItems: true }, [{ a: 1, b: 2 }, { b: 2, a: 1 }]);
  no({ prefixItems: [{ type: 'string' }], items: false }, ['a', 'b']); no({ contains: { const: 1 } }, [2]);
  no({ minProperties: 1 }, { a: null }); no({ maxProperties: 1 }, { a: 1, b: 2 });
  no({ additionalProperties: { type: 'string' } }, { a: 1 });
  no({ properties: {}, additionalProperties: false }, { constructor: 1 });
  no({ required: ['toString'] }, {});
  no({ oneOf: [{ type: 'number' }, { minimum: 1 }] }, 2); no({ allOf: [{ minimum: 1 }] }, 0); no({ not: { const: 'x' } }, 'x');
  no({ if: { required: ['a'] }, then: { required: ['b'] } }, { a: 1 }); no({ patternProperties: { '^n': { type: 'number' } } }, { n1: 'x' });
  no({ dependentRequired: { a: ['b'] } }, { a: 1 }); no({ $defs: { s: { maxLength: 1 } }, properties: { a: { $ref: '#/$defs/s' } } }, { a: 'xx' });
});

for (const [name, key, sent, raw] of [
  ['a space after it', 'sk-pretend-0123456789 ', 401, (got) => ({ error: { message: `you sent ${got}` } })],
  ['a line end after it', 'sk-pretend-0123456789\r\n', 401, (got) => `you sent ${got}`],
  ['an error cut in the middle of it', 'sk-pretend-0123456789', 401, (got) => `${'x'.repeat(590 - 'Bearer '.length)}${got}`],
  ['JSON with another shape', 'sk-"quoted"-0123456789', 401, (got) => ({ you: got })],
]) {
  test(`a key is dots, also with ${name}`, async (t) => {
    const address = await serve(t, (method, path, request) => {
      const body = raw(request.headers.authorization);
      return [sent, body, typeof body === 'string' ? 'text/plain' : 'application/json'];
    });
    const talk = createTalk({ service: { kind: 'openai', address, key, model: 'm' }, instructions: 'x', act: async () => ({ ok: true }) });
    const { why } = await talk.send('go');
    const checked = await check({ kind: 'openai', address, key, model: 'm' });
    for (const text of [why, checked.why]) assert.doesNotMatch(text, /sk-/);
  });
}

function small(answers, { act = async (name) => name === 'read_file' ? { ok: false, code: 'not_found', message: 'no file' } : { ok: true }, ...more } = {}) {
  const engine = pretendEngine(answers, more);
  const acted = [];
  const s = createSmall({ engine, apps: async () => ['hello'], act: async (name, input) => { acted.push(name); return act(name, input, s); }, ...more });
  return { s, engine, acted };
}
const run = (n) => `{"do":"run","input":{"command":"echo ${n}"}}`;

test('a message typed during the last allowed action is answered', async () => {
  const x = small([run(1), run(2), '{"say":"Both."}'], { steps: 1, act: async (n, i, s) => { if (i.command === 'echo 1') s.send('and two'); return { ok: true }; } });
  const out = await x.s.send('one');
  assert.equal(x.acted.length, 2);
  assert.equal(out.ended, 'limit');
  const y = small([run(1), '{"say":"Yes."}'], { steps: 1, act: async (n, i, s) => { s.send('well?'); return { ok: true }; } });
  assert.deepEqual(await y.s.send('one'), { ended: 'answered', why: null });
  assert.equal(y.s.lines().at(-1).text, 'Yes.');
});

test('a message typed while nothing is said, or while it repeats itself, is answered', async () => {
  let x;
  x = small(['{"say":""}', '{"say":"Here."}']);
  const first = x.s.send('a');
  x.s.on((e) => { if (e.type === 'usage' && x.engine.asked.length === 1) x.s.send('b'); });
  await first;
  assert.equal(x.s.lines().at(-1).text, 'Here.');
  const bad = '{"do":"open","input":{"app":"nope"}}';
  const y = small([bad, bad, '{"say":"Here."}']);
  y.s.on((e) => { if (e.type === 'usage' && y.engine.asked.length === 2) y.s.send('b'); });
  await y.s.send('a');
  assert.equal(y.engine.asked.length, 3);
});

for (const [name, input] of [['run', '{"command":"rm x"}'], ['write_file', '{"path":"/home/me/a","text":"t"}']]) {
  test(`Stop, pressed as ${name} begins: it isn’t done`, async () => {
    const x = small([`{"do":"${name}","input":${input}}`]);
    x.s.on((e) => { if (e.type === 'action') x.s.stop(); });
    assert.equal((await x.s.send('go')).ended, 'stopped');
    assert.deepEqual(x.acted, []);
  });
}

test('Stop while it looks whether a file is there: nothing is written', async () => {
  const x = small(['{"do":"write_file","input":{"path":"/home/me/a","text":"t"}}'], { act: (n, i, s) => { queueMicrotask(() => s.stop()); return { ok: false, code: 'not_found' }; } });
  await x.s.send('go');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(x.acted, ['read_file']);
});

test('JSON is never shown as the AI’s words', async () => {
  for (const raw of ['{}', '[]', '{ }', '[1, 2]', '["a","b"]', '{{}}', '```json\n[]\n```', 'Sure! {}', 'Here: ["a.txt"]', 'Answer: []', '{}.', '[1, 2,', '<think>x</think>[]']) {
    assert.deepEqual(read(raw), { broken: true, empty: true }, raw);
    const x = small([raw, raw]);
    await x.s.send('go');
    assert.deepEqual(x.s.lines().filter((l) => l.from !== 'person'), [], raw);
  }
  for (const words of ['Use {} for that.', 'find . -exec rm {} \; does it.', 'Set ${HOME} first.', '[1] is the first.', 'There are 42.', '[Note] done.']) {
    assert.deepEqual(read(words), { text: words }, words);
  }
  assert.deepEqual(read('"Hello"'), { text: 'Hello' });
  const x = small(['{"do":"open","input":{"app":"nope"}}', '{}', '{"say":"Done!"}']);
  await x.s.send('open nope');
  assert.match(x.s.lines().at(-1).text, /no app called `nope`/);
});

test('Stop while the AI says all went well: the failure is still the last line', async () => {
  const x = small(['{"do":"open","input":{"app":"nope"}}', `{"say":"${'All went well. '.repeat(30)}"}`], { slow: 2 });
  x.s.on((e) => { if (e.type === 'text' && e.text) queueMicrotask(() => x.s.stop()); });
  assert.equal((await x.s.send('go')).ended, 'stopped');
  const lines = x.s.lines();
  assert.match(lines.at(-1).text, /no app called `nope`/);
  assert.match(lines.at(-2).text, /^A/);
});

test('in the chat the failure is a line of its own, also after Stop and a reload', async () => {
  const store = new Map([['harbour-os-3-assistant', JSON.stringify({ ai: 'small', size: 'small' })]]);
  globalThis.window = {};
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const until = async (there) => { while (!there()) await new Promise((r) => setTimeout(r, 5)); };
  const answers = () => ['{"do":"open","input":{"app":"nope"}}', `{"say":"${'All went well. '.repeat(100)}"}`];
  const engines = (engine) => ({ start: async () => engine, busy() {}, rest() {}, release() {} });
  const os = standinOs();
  os.permissions.hide ??= (s) => s;
  const session = createSession(os, engines(pretendEngine(answers(), { slow: 3 })));
  session.send('open nope');
  await until(() => session.log.some((e) => e.t === 'ai' && e.text));
  // As a reload would find it.
  await new Promise((r) => setTimeout(r, 600));
  const again = createSession(os, {});
  again.load();
  assert.match(again.log.at(-1).text, /no app called `nope`/i);
  session.stop();
  const ai = session.log.filter((e) => e.t === 'ai');
  assert.equal(ai.length, 2);
  assert.match(ai[1].text, /^There is no app called `nope`/);
});

test('a look at a file that doesn’t work says so, and why', async () => {
  for (const [look, why] of [
    [() => ({ ok: false, code: 'not_allowed', message: 'Not yours.' }), 'Not yours'],
    [() => { throw new Error('the runtime has gone'); }, 'the runtime has gone'],
    [() => undefined, 'there was no answer'],
  ]) {
    const x = small(['{"do":"write_file","input":{"path":"/home/me/a","text":"t"}}'], { act: look });
    await x.s.send('write');
    assert.equal(x.s.lines().find((l) => l.from === 'action').answer.message, `/home/me/a couldn't be looked at: ${why}. Nothing was changed.`);
    assert.deepEqual(x.acted, ['read_file']);
  }
});
