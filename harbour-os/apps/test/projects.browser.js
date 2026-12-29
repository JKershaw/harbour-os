// "Your projects" and package files, as a person uses them. What git and the package file bring is real. Needs the internet.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const yours = () => it.page.locator('[data-part=yours]');
const press = (name) => it.page.getByRole('button', { name, exact: true }).first().click();
const line = (name) => yours().locator('li').filter({ hasText: name });
const about = () => it.page.evaluate(() => os.records.all('windows').map((one) => one.shows.about));
before(async () => {
  it = await opener.open({
    query: 'open',
    width: 900,
    before: (page) => page.route('https://api.github.com/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const files = pathname.includes('/ada/site/') ? ['package.json'] : pathname.includes('/ada/page/') ? ['index.html'] : ['README.md'];
      if (pathname.endsWith('/contents/')) return route.fulfill({ headers: cors, json: files.map((name) => ({ name })) });
      if (pathname.endsWith('/contents/package.json')) return route.fulfill({ headers: cors, json: { content: btoa('{"scripts":{"start":"node a.js"}}') } });
      if (pathname.startsWith('/repos/JKershaw/canon')) return route.continue(); // what git fetches is real
      return route.fulfill({ headers: cors, status: 404, json: {} });
    }),
  });
  await it.page.evaluate(() => os.desktop.screen('files', { title: 'Files', draw: () => () => {} }));
});
after(async () => { assert.deepEqual(it.errors, []); await it.close(); });

test('one button connects, and then they are listed, with a field when there are many', async () => {
  await it.page.evaluate(() => {
    const one = (name, n, about = '') => ({ name, about, address: `https://github.com/${name}`, changed: `2026-12-${20 - n}` });
    os.permissions.github.list = [one('JKershaw/canon', 0, 'In plain English'), one('ada/site', 1), one('ada/page', 2), ...Array.from({ length: 8 }, (_, n) => one(`ada/thing-${n}`, n + 3))];
  });
  assert.match(await yours().innerText(), /server of this Harbour OS, encrypted/);
  assert.equal(await yours().getByRole('button', { name: 'Connect GitHub' }).getAttribute('data-person'), '');
  await press('Connect GitHub');
  await it.page.waitForSelector('text=ada/thing-7');
  assert.equal((await yours().locator('li').first().innerText()).split('\n')[0], 'JKershaw/canon');
  await it.page.getByLabel('Find one of your projects').fill('PLAIN');
  assert.equal(await yours().locator('li').count(), 1);
  await it.page.getByLabel('Find one of your projects').fill('');
  // They stand below our own list, and what each can do is looked up when it comes into sight.
  await yours().locator('li', { hasText: 'ada/page' }).scrollIntoViewIfNeeded();
  await line('ada/site').getByRole('button', { name: 'Install' }).waitFor();
  await line('ada/page').getByRole('button', { name: 'Install' }).waitFor();
  assert.equal(await line('JKershaw').getByRole('button').count(), 1);
});

test('Get fetches one with git, and never over something that is there', async () => {
  await it.page.evaluate(() => os.runtime.files.write('/home/me/site/mine.txt', new TextEncoder().encode('mine')));
  await line('ada/site').getByRole('button', { name: 'Get' }).click();
  await it.page.waitForSelector('text=There is something called /home/me/site already, so nothing was changed.');
  await line('ada/site').getByRole('button', { name: 'Open' }).waitFor();
  assert.deepEqual(await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/site')).map((one) => one.name)), ['mine.txt']);
  await line('JKershaw').getByRole('button', { name: 'Get' }).click();
  await it.page.waitForSelector('text=/Fetching it/');
  await line('JKershaw').getByRole('button', { name: 'Open in Canon' }).waitFor({ timeout: 100_000 }); // without a relay every file comes by itself
  assert.match(await line('JKershaw').getByRole('button', { name: 'Open in Canon' }).getAttribute('class'), /primary/);
  await it.page.waitForTimeout(500);
  assert.ok(!(await about()).includes('/home/me/canon'), 'the Store stays in front');
  assert.deepEqual((await it.page.evaluate(async () => (await os.runtime.files.list('/home/me/apps')).map((one) => one.name))).sort(), ['hello', 'notes', 'sheep', 'terminal']);
  await line('ada/thing-0').getByRole('button', { name: 'Get' }).click();
  await it.page.waitForSelector('text=GitHub didn’t give out ada/thing-0');
});

test('Open in Canon gets Canon first', async () => {
  await line('JKershaw').getByRole('button', { name: 'Open in Canon' }).click();
  await it.page.waitForSelector('text=Installing Canon first.');
  await it.page.waitForFunction(() => os.records.all('programs').some((one) => one.app === 'canon' && /http:\/\/(localhost|127\.0\.0\.1):\d+/.test(os.programs.text(one.id))), null, { timeout: 40_000 });
  const app = await it.page.evaluate(() => os.records.get('apps', 'canon'));
  assert.match(app.version, /^\d+\.\d+\.\d+(-[\w.-]+)?$/);
  assert.deepEqual([app.name, app.start.folder], ['Canon', '/home/me']);
});
