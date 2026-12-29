// The two largest on our list: Node-RED, with 100 MB of packages, and Claude Code. Needs the internet.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
before(async () => { it = await opener.open(); });
after(() => it.close());

test('Node-RED keeps its data apart and serves its page', async () => {
  assert.deepEqual(await it.act('install', { source: 'npm:node-red' }), { ok: true, app: 'node-red' });
  const { program } = await it.act('open', { app: 'node-red' });
  await it.page.waitForFunction((one) => os.records.get('programs', one).pages.length, program, { timeout: 40_000 });
  assert.ok((await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/apps/node-red/data')).map((one) => one.name))).includes('settings.js'));
  assert.ok((await it.act('uninstall', { app: 'node-red', keep_data: false })).ok);
});

test('Claude Code takes a key on its page, which says both ways, and then asks its own questions', async () => {
  assert.deepEqual(await it.act('install', { source: 'npm:@anthropic-ai/claude-code' }), { ok: true, app: 'claude-code' });
  await it.act('open', { screen: 'store', about: 'claude-code' });
  await it.page.waitForSelector('text=One of the two is enough.');
  await it.page.locator('input[type=password]').fill('sk-ant-made-up-key-0123456789');
  await it.page.getByRole('button', { name: 'Save: settings of Claude Code' }).click();
  await it.page.waitForSelector('text=Saved.');
  assert.equal(JSON.stringify(await it.page.evaluate(() => [os.records.all('apps'), os.records.all('activity')])).includes('made-up'), false);
  await it.page.getByRole('button', { name: 'Open Claude Code', exact: true }).click();
  await it.page.waitForFunction(() => os.records.all('programs').some((one) => one.app === 'claude-code' && /trust/i.test(os.programs.text(one.id))), null, { timeout: 25_000 });
});
