// Built from canon/parts.md, "`assistant`": `ask(which)`, with a pretend service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../ask.js';
import { standinOs } from './standin/os.js';
import { anthropicAnswer, body } from './standin/service.js';

test('ask asks once for one word, and says why when it can’t', async (t) => {
  const store = new Map([['harbour-os-3-assistant', JSON.stringify({ ai: 'anthropic', model: 'm' })]]);
  globalThis.window = {};
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  let asked = 0;
  let status = 200;
  t.mock.method(globalThis, 'fetch', async () => {
    asked++;
    if (status !== 200) return new Response('{"error":{"message":"Overloaded"}}', { status });
    return new Response(body(anthropicAnswer({ text: 'Hello' })));
  });
  const about = { os: standinOs(), engines: {}, session: () => null };
  assert.equal((await ask(about, 'service')).ok, false);
  assert.equal(asked, 0);
  store.set('secret-ai', 'sk-pretend-key');
  assert.deepEqual(await ask(about, 'service'), { ok: true, text: 'Hello', why: null });
  assert.equal(asked, 1);
  status = 529;
  const busy = await ask(about, 'service');
  assert.ok(!busy.ok && busy.why);
  assert.equal(asked, 2);
  assert.equal((await ask({ ...about, session: () => ({ family: 'talk' }) }, 'service')).ok, false);
  assert.equal((await ask(about, 'other')).ok, false);
  assert.equal(asked, 2);
});
