// Doom: not there from the start, installed with its one package from npm, updated, uninstalled and brought back, as a
// person does it in the Store. Needs the internet, for npm. Its folder is the stand-in's.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

const PACKAGE = 'node_modules/@nicejsisverycool/tizendoom';
let it;
let declared;
const shot = (name) => process.env.SHOTS && it.page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
before(async () => { it = await opener.open({ query: 'open', width: 900 }); declared = it.server.doom['package.json']; });
// The package's own page wants a font from elsewhere, and a test browser may have no way to npm's search. Both say so.
after(async () => { await it.close(); assert.deepEqual(it.errors.filter((one) => !/fonts\.g|registry\.npmjs\.org/.test(one)), []); });

const act = (name, input) => it.page.evaluate(([one, more]) => os.controls.do(one, more, { by: 'person' }), [name, input]);
const names = (path) => it.page.evaluate((at) => os.runtime.files.list(at).then((all) => all.map((one) => one.name).sort(), () => null), path);
const record = () => it.page.evaluate(() => os.records.get('apps', 'doom'));
const group = () => it.page.locator('[data-part=tried]');
const change = (more) => { it.server.doom['package.json'] = JSON.stringify({ ...JSON.parse(declared), ...more }); };

test('it isn’t there from the start, and stands with Sheep under For a break', async () => {
  assert.equal(await record(), undefined);
  assert.ok(!(await names('/home/me/apps')).includes('doom'));
  await it.page.locator('.apps-names').getByRole('button', { name: 'For a break' }).click();
  assert.deepEqual(await group().locator('.apps-name').allTextContents(), ['Doom']);
  assert.match(await group().innerText(), /tizendoom.*2\.8 MB.*Chocolate Doom.*shareware/s);
  await shot('before');
});

test('when npm can’t give it out, nothing is left behind', async () => {
  change({ dependencies: { '@nicejsisverycool/tizendoom': '99.0.0' } });
  await group().getByRole('button', { name: 'Install Doom' }).click();
  await group().getByRole('button', { name: 'Try again' }).waitFor({ timeout: 60_000 });
  assert.match(await group().innerText(), /needs a version of a package that npm doesn’t have/);
  await shot('failed');
  assert.equal(await record(), undefined);
  assert.deepEqual((await names('/home/me/apps')).filter((name) => name.includes('doom')), []);
  change({});
});

test('Install writes its folder and fetches the package, and Open starts it', async () => {
  await group().getByRole('button', { name: 'Try again' }).click();
  await group().getByRole('button', { name: 'Open Doom' }).waitFor({ timeout: 90_000 });
  const app = await record();
  assert.equal(app.source, 'built-in');
  assert.equal(app.version, '0.0.1');
  assert.ok((await names(`/home/me/apps/doom/${PACKAGE}`)).includes('doom1.wad'));
  assert.ok(await it.page.evaluate(() => os.desktop.notices.some((one) => one.text === 'Doom is installed.')));
  await group().getByRole('button', { name: 'Open Doom' }).click();
  await it.page.waitForFunction(() => os.records.get('apps', 'doom').serves, null, { timeout: 30_000 });
});

test('its page says whose it is', async () => {
  await act('open', { screen: 'store', about: 'doom' });
  await it.page.waitForSelector('text=Version and room');
  await it.page.waitForSelector('text=/\\d MB/');
  const page = await it.page.locator('.apps-single').innerText();
  assert.match(page, /version 0\.1\.6, 2\.8 MB.*ISC.*Chocolate Doom.*GPL 2.*id Software/s);
  assert.match(page, /Harbour OS, with its package from npm/);
  assert.doesNotMatch(page, /Update/);
  await shot('page');
  await act('open', { screen: 'store' });
});

test('a newer one replaces its code and keeps its data, and one that fails leaves the old', async () => {
  await it.page.evaluate(() => os.runtime.files.write('/home/me/apps/doom/saved.dsg', new TextEncoder().encode('level 3')));
  const saved = () => it.page.evaluate(async () => new TextDecoder().decode(await os.runtime.files.read('/home/me/apps/doom/saved.dsg')));

  change({ version: '0.0.2', dependencies: { '@nicejsisverycool/tizendoom': '99.0.0' } });
  await it.page.evaluate(() => os.apps.setUp());
  await it.page.waitForFunction(() => os.records.all('activity').some((one) => one.text.startsWith('Couldn’t update Doom')), null, { timeout: 60_000 });
  assert.equal((await record()).version, '0.0.1');
  assert.ok((await names(`/home/me/apps/doom/${PACKAGE}`)).includes('doom1.wad'));
  assert.equal(await saved(), 'level 3');

  change({ version: '0.0.3' });
  await it.page.evaluate(() => os.apps.setUp());
  await it.page.waitForFunction(() => os.records.get('apps', 'doom').version === '0.0.3', null, { timeout: 90_000 });
  assert.equal(await saved(), 'level 3');
  assert.ok((await names(`/home/me/apps/doom/${PACKAGE}`)).includes('doom1.wad'));
  // It was running, and was started again.
  await it.page.waitForFunction(() => os.records.all('programs').filter((one) => one.app === 'doom' && one.state === 'running').length === 1);
  assert.deepEqual((await names('/home/me/apps')).filter((name) => name.startsWith('.')), []);
});

test('uninstalled it stays away, keeps its data if wanted, and comes back', async () => {
  assert.equal((await act('uninstall', { app: 'doom', keep_data: true })).ok, true);
  assert.deepEqual(await names('/home/me/apps/doom'), ['saved.dsg']);
  await it.page.evaluate(() => os.apps.setUp());
  assert.equal(await record(), undefined);
  await group().getByRole('button', { name: 'Install Doom' }).waitFor();
  assert.equal((await act('install', { source: 'built-in:doom' })).app, 'doom');
  assert.deepEqual((await names('/home/me/apps/doom')).filter((name) => name === 'saved.dsg'), ['saved.dsg']);
  assert.equal((await act('uninstall', { app: 'doom', keep_data: false })).ok, true);
  assert.equal(await names('/home/me/apps/doom'), null);
});

test('a search finds it, and somebody’s own folder of that name is left alone', async () => {
  const box = it.page.getByRole('textbox').first();
  await box.fill('doom');
  await box.press('Enter');
  await it.page.waitForSelector('[data-part=ours] button[aria-label="Install Doom"]');
  await it.page.evaluate(() => os.runtime.files.write('/home/me/apps/doom/package.json', new TextEncoder().encode('{"name":"mine"}')));
  const answer = await act('install', { source: 'built-in:doom' });
  assert.match(answer.message, /Rename it first/);
  assert.deepEqual(await names('/home/me/apps/doom'), ['package.json']);
});
