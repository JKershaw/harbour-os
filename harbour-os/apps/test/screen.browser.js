// The Store as a person uses it, with the mouse and the keyboard. Needs the internet.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
const shot = (name) => process.env.SHOTS && it.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const press = (name, more = {}) => it.page.getByRole('button', { name, exact: true, ...more }).first().click();
before(async () => { it = await opener.open({ query: 'open', width: 900 }); });
after(async () => { assert.deepEqual(it.errors, []); await it.close(); });

test('searching, a no, and cancelling', async () => {
  const box = it.page.getByRole('textbox').first();
  await box.fill('claude code');
  await box.press('Enter');
  assert.match(await it.page.locator('[data-part=ours]').innerText(), /^On our list, tried here\s+Claude Code/);
  await it.page.waitForSelector('text=Being found here says nothing');
  await box.fill('left-pad');
  await box.press('Enter');
  await it.page.waitForSelector('text=Being found here says nothing');
  assert.match(await it.page.locator('[data-part=results] li').first().innerText(), /^left-pad\s+Library/);
  await press('Add left-pad to a project');
  await press('Add in a terminal: left-pad');
  await it.page.waitForFunction(() => os.ran);
  assert.deepEqual(await it.page.evaluate(() => os.ran), { command: 'npm install left-pad', folder: '/home/me/my-project' });
  await box.fill('cowsay@1.5.0');
  await press('Install');
  await it.page.waitForSelector('text=Waiting for you to allow it.');
  await shot('waiting');
  await press('Not now');
  await it.page.waitForFunction(() => !document.querySelector('[data-part=now] li'));
  await box.press('Enter');
  await press('Cancel installing cowsay');
  await it.page.waitForFunction(() => !document.querySelector('.question') && !document.querySelector('[data-part=now] li'));
});

test('an app’s page: open, change its words, start again, uninstall', async () => {
  await press('Install HTTP Server');
  await press('HTTP Server', { timeout: 30_000 });
  await it.page.waitForSelector('text=This is the newest version.');
  await it.page.waitForSelector('text=/\\d MB|\\d KB/');
  await press('Open HTTP Server');
  await it.page.waitForSelector('text=Some pages forbid', { timeout: 15_000 });
  await it.page.getByLabel('Words after the command').fill('/home/me/apps "-c-1"');
  await press('Save: settings of HTTP Server');
  await it.page.waitForSelector('text=still running with what it had before');
  await shot('page');
  await press('Start again: HTTP Server');
  await it.page.waitForFunction(() => os.records.all('programs').some((one) => one.state === 'running' && /serving \/home\/me\/apps/.test(os.programs.text(one.id).replace(/\x1b\[\d+m/g, ''))));
  await it.page.evaluate(() => os.records.change('apps', 'http-server', { allowed: [{ id: 'github', text: 'Use your GitHub account' }] }));
  await press('Take back: Use your GitHub account');
  await it.page.waitForFunction(() => !os.records.get('apps', 'http-server').allowed.length);
  // Open and Uninstall stand together at the top, and the question is Desktop's.
  assert.deepEqual(await it.page.locator('.apps-top button').allTextContents(), ['Open', 'Uninstall…']);
  await press('Uninstall…');
  assert.deepEqual(await it.page.evaluate(() => os.desktop.asked.map(([what, app, at]) => [what, app, at.below])), [['uninstall', 'http-server', true]]);
  assert.match((await it.page.evaluate(() => os.apps.room('http-server'))).code, /KB|MB/);
  assert.equal(await it.page.evaluate(() => os.apps.newer('http-server')), null);
  await it.page.evaluate(() => os.controls.do('uninstall', { app: 'http-server', keep_data: false }, { by: 'person' }));
  // Its page has nothing left to show, and goes back to the list.
  await it.page.waitForSelector('text=Tried by us');
  assert.equal(await it.page.evaluate(() => os.records.get('apps', 'http-server')), undefined);
  assert.equal(await it.page.getByRole('button', { name: 'Install HTTP Server' }).count(), 1);
  await press('More for Hello');
  assert.deepEqual((await it.page.evaluate(() => os.desktop.asked.at(-1))).slice(0, 2), ['menu', 'hello']);
});

test('one that came with Harbour OS goes, stays away, and comes back when it is wanted', async () => {
  const here = () => it.page.evaluate(() => os.records.all('apps').map((one) => one.id));
  const act = (name, input) => it.page.evaluate(([one, more]) => os.controls.do(one, more, { by: 'person' }), [name, input]);
  await it.page.evaluate(() => os.apps.change('hello', { extraArgs: ['--mine'] }));
  assert.equal((await act('uninstall', { app: 'terminal' })).code, 'not_allowed');
  assert.equal((await act('uninstall', { app: 'hello' })).ok, true);
  // As if somebody had deleted the folder in a terminal.
  await it.page.evaluate(() => os.runtime.files.remove('/home/me/apps/sheep'));
  await it.page.evaluate(() => os.apps.setUp());
  assert.ok(!(await here()).some((id) => ['hello', 'sheep'].includes(id)));
  await it.page.waitForSelector('button[aria-label="Install Sheep"]');
  assert.deepEqual((await it.page.locator('[data-part=tried] strong').allTextContents()).slice(-3), ['Hello', 'Doom', 'Sheep']);
  assert.deepEqual((await it.page.locator('[data-part=tried] h3').allTextContents()), ['AI that codes', 'Projects', 'Notes and slides', 'Building blocks', 'For a break']);
  await it.page.locator('.apps-names').getByRole('button', { name: 'Building blocks' }).click();
  assert.deepEqual(await it.page.locator('[data-part=tried] .apps-name').allTextContents(), ['Node-RED', 'JSON Server', 'HTTP Server', 'Hello']);
  assert.deepEqual(await it.page.locator('[data-part=names] [aria-pressed=true]').allTextContents(), ['Building blocks']);
  // It is remembered while the window shows an app's page, and forgotten with the window.
  await it.page.evaluate(() => os.controls.do('open', { screen: 'store', about: 'terminal' }, { by: 'person' }));
  await it.page.waitForSelector('text=Version and room');
  await it.page.evaluate(() => os.controls.do('open', { screen: 'store' }, { by: 'person' }));
  assert.deepEqual(await it.page.locator('[data-part=tried] h3').allTextContents(), ['Building blocks']);
  await it.page.locator('.apps-names').getByRole('button', { name: 'All' }).click();
  assert.equal(await it.page.locator('[data-part=tried] h3').count(), 5);
  await press('Install Hello');
  await it.page.waitForSelector('button[aria-label="Open Hello"]');
  assert.deepEqual(await it.page.evaluate(() => os.records.get('apps', 'hello').extraArgs), ['--mine']);
  assert.equal((await act('install', { source: 'built-in:sheep' })).app, 'sheep');
  assert.equal((await act('install', { source: 'built-in:other' })).code, 'not_found');
  // A file of it that was deleted doesn't come back either.
  await it.page.evaluate(() => os.runtime.files.remove('/home/me/apps/hello/page.html'));
  await it.page.evaluate(() => os.apps.setUp());
  assert.ok(!(await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/apps/hello')).map((one) => one.name))).includes('page.html'));
});

test('with an app of one’s own, all that came with Harbour OS can go and come back', async () => {
  const act = (name, input) => it.page.evaluate(([one, more]) => os.controls.do(one, more, { by: 'person' }), [name, input]);
  const names = ['Notes', 'Sheep', 'Hello'];
  assert.equal((await act('install', { source: 'npm:http-server' })).ok, true);
  for (const name of names) assert.equal((await act('uninstall', { app: name.toLowerCase() })).ok, true);
  // Opened afresh, as somebody does later.
  await act('open', { screen: 'store', about: 'terminal' });
  await it.page.waitForSelector('text=Version and room');
  await act('open', { screen: 'store' });
  const tried = it.page.locator('[data-part=tried]');
  for (const name of names) await tried.getByRole('button', { name: `Install ${name}` }).waitFor();
  assert.equal(await tried.getByRole('button', { name: 'Open HTTP Server' }).count(), 1);
  for (const name of names) {
    await tried.getByRole('button', { name: `Install ${name}` }).click();
    await it.page.locator('[data-part=installed]').getByRole('button', { name: `Open ${name}` }).waitFor();
  }
  assert.deepEqual(it.errors, []);
  assert.equal((await act('uninstall', { app: 'http-server', keep_data: false })).ok, true);
});

test('a small folder is chosen, and what fails can be tried again and dismissed', async () => {
  const from = new URL('./stand-in', import.meta.url).pathname;
  await it.page.locator('input[webkitdirectory]').setInputFiles(from);
  await it.page.waitForSelector('text=stand-in isn’t an app: it has no package.json');
  await shot('failed');
  await press('Try again: stand-in');
  await it.page.waitForSelector('text=Copying the files.');
  await it.page.waitForSelector('text=stand-in isn’t an app');
  await press('Dismiss: stand-in');
  assert.equal(await it.page.locator('text=stand-in isn’t an app').count(), 0);
  assert.deepEqual(await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/apps')).map((one) => one.name).sort()), ['hello', 'notes', 'sheep', 'terminal']);
});

test('somebody who closed the Store hears how it ended', async () => {
  await press('Install JSON Server');
  await it.page.evaluate(() => os.desktop.close(os.records.all('windows').find((one) => one.shows.screen).id));
  await it.page.waitForFunction(() => os.desktop.notices.at(-1)?.text.startsWith('JSON'), null, { timeout: 30_000 });
  assert.equal(await it.page.evaluate(() => os.desktop.notices.at(-1).text), 'JSON Server is installed.');
});
