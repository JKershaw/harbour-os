// The apps on our own list that serve a page, installed and opened in a real browser. Needs the internet.
// Claude Code and Node-RED are in large.browser.js.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
before(async () => { it = await opener.open(); });
after(() => it.close());

const apps = [
  ['npm:tiddlywiki', 'tiddlywiki', 'My TiddlyWiki'], ['npm:@marp-team/marp-cli', 'marp-cli', 'example.md'], ['npm:json-server', 'json-server', '/boats'],
  ['npm:http-server', 'http-server', 'apps'],
];
test('each installs without a question and serves its page', async () => {
  const wrong = [];
  await Promise.all(apps.map(async ([source, id, text]) => {
    assert.deepEqual(await it.act('install', { source }), { ok: true, app: id });
    const { program } = await it.act('open', { app: id });
    await it.page.waitForFunction((one) => os.records.get('programs', one).pages.length || os.records.get('programs', one).exit !== undefined, program, { timeout: 25_000 });
    let found = false;
    for (let n = 0; n < 60 && !found; n += 1) {
      for (const frame of it.page.frames()) if (frame !== it.page.mainFrame() && (await frame.evaluate((one) => document.body.innerText.includes(one), text).catch(() => false))) found = true;
      if (!found) await it.page.waitForTimeout(250);
    }
    if (!found) wrong.push([id, await it.page.evaluate((one) => os.programs.text(one).slice(-600), program)]);
  }));
  assert.deepEqual(wrong, []);
  const data = await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/apps/tiddlywiki')).map((one) => one.name));
  assert.ok(data.includes('notes'));
  if (process.env.SHOT) await it.page.screenshot({ path: process.env.SHOT });
});
