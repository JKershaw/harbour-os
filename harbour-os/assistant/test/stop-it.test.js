import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../session.js';
import { standinOs } from './standin/os.js';
import { anthropicAnswer, body } from './standin/service.js';

const until = async (there) => { while (!there()) await new Promise((r) => setTimeout(r, 10)); };

test('Stop it ends the answer, and nothing more is asked of the AI until the person writes', async (t) => {
  const store = new Map([['harbour-os-3-assistant', JSON.stringify({ ai: 'anthropic', model: 'm' })], ['secret-ai', 'sk-pretend-key']]);
  globalThis.window = {};
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    asked++;
    return new Response(body(anthropicAnswer(asked === 1 ? { calls: [{ id: 'a', name: 'open', input: { app: 'sheep' } }] } : { text: 'Here.' })));
  });
  const os = standinOs();
  const session = createSession(os, {});
  const first = session.send('Open the game');
  await until(() => os.log.length);
  os.log[0].from.onStop();
  assert.equal(session.working, false);
  await first;
  assert.equal(asked, 1);
  assert.deepEqual(session.log.map((e) => e.t), ['person', 'action', 'usage', 'note']);
  assert.equal(session.log[1].said, 'Opening Sheep, stopped before it answered');
  assert.equal(session.log[3].text, 'Stopped.');
  assert.ok(!session.log.some((e) => e.t === 'ai'));
  await session.send('and now?');
  assert.equal(asked, 2);
  assert.equal(session.log.findLast((e) => e.t === 'ai').text, 'Here.');
});
