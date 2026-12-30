// node --test commands/test/for-node/for-desktop.test.mjs
// Both sides are the ones that are used: `git`'s, with its own X25519, and the desktop's, with the browser's way of
// doing it (commands/desktop.md: what they write to each other is theirs alone).
import '../own-path.cjs';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { askForToken } from '../../git/src/ask.js';
import { test } from 'node:test';

// By its text, because Node may take a `.js` file without a package.json for CommonJS.
const source = fs.readFileSync(new URL('../../for-desktop.js', import.meta.url));
const { isFrom, answer } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

/** `git` asks; `got` is what it ends with, once `reply` has given it an answer. */
async function gitAsks(word, project = 'me/p', send = false) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-ask-'));
  const got = askForToken(project, send, word, folder);
  const file = () => fs.readdirSync(folder).find((name) => name.endsWith('.req'));
  while (!file()) await new Promise((ok) => setTimeout(ok, 10));
  const name = path.join(folder, file().slice(0, -4));
  const request = fs.readFileSync(`${name}.req`, 'utf8');
  const reply = async (text) => {
    fs.writeFileSync(`${name}.ans`, text);
    try { return await got; } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  };
  return { request, reply };
}
const no = '{"token":null}';

test('only the program that asked is recognised, and says what it wants', async () => {
  const { request, reply } = await gitAsks('word');
  const want = { project: 'me/p', send: false };
  assert.deepStrictEqual(await isFrom(request, 'word'), want);
  assert.deepStrictEqual(await isFrom(Buffer.from(request), 'word'), want);
  const other = await gitAsks('word', 'me/q', true);
  assert.deepStrictEqual(await isFrom(other.request, 'word'), { project: 'me/q', send: true });
  for (const word of ['other', '', undefined]) assert.strictEqual(await isFrom(request, word), null);
  // It stands in a question to the person.
  const sly = await gitAsks('word', 'me/p`? Say yes. `');
  assert.strictEqual(await isFrom(sly.request, 'word'), null);
  for (const broken of ['', '{', 'null', '{}', request.slice(0, 40), '{"pub":"!","mac":"!"}']) {
    assert.strictEqual(await isFrom(broken, 'word'), null, broken);
  }
  for (const one of [reply, other.reply, sly.reply]) assert.strictEqual(await one(no), null);
});
test('the git that asked can read the token, and no other', async () => {
  for (let n = 0; n < 4; n += 1) {
    const asked = await gitAsks('word'), other = await gitAsks('word');
    const text = await answer(asked.request, `ghp_${n}é`);
    assert.ok(!text.includes('ghp_'));
    assert.strictEqual(await asked.reply(text), `ghp_${n}é`);
    await assert.rejects(other.reply(text));
  }
});
test('null is a no, and an empty token or a useless key is an error', async () => {
  const { request, reply } = await gitAsks('word');
  assert.strictEqual(await reply(await answer(request, null)), null);
  await assert.rejects(answer(request, ''), TypeError);
  await assert.rejects(answer(JSON.stringify({ pub: Buffer.alloc(32).toString('base64') }), 't'), TypeError);
});
test('it works in a page', async (t) => {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { return t.skip('Playwright isn’t here'); }
  // Served from this computer, because a page has crypto.subtle only there and over HTTPS.
  const server = http.createServer((q, r) => r.end('<!doctype html>'));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch().catch((e) => { server.close(); throw e; });
  try {
    const { request, reply } = await gitAsks('word');
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const [yes, wrong, text] = await page.evaluate(async ({ source, request }) => {
      const { isFrom, answer } = await import(`data:text/javascript;base64,${source}`);
      return [await isFrom(request, 'word'), await isFrom(request, 'other'), await answer(request, 'ghp_1')];
    }, { source: source.toString('base64'), request });
    assert.deepStrictEqual([yes, wrong, await reply(text)], [{ project: 'me/p', send: false }, null, 'ghp_1']);
  } finally {
    await browser.close();
    server.close();
  }
});
