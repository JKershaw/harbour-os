// Apps from single files, folders and GitHub, in a real browser. Needs the internet.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
const write = (path, text) => it.page.evaluate(([at, to]) => os.runtime.files.write(at, new TextEncoder().encode(to)), [path, text]);
const names = (path) => it.page.evaluate(async (at) => (await os.runtime.files.list(at)).map((one) => one.name).sort(), path);
const record = (id) => it.page.evaluate((one) => os.records.get('apps', one), id);

/** Opens an app and gives what its page shows. */
async function shown(app, text) {
  const { program } = await it.act('open', { app });
  await it.page.waitForSelector(`#win-${program} iframe`, { timeout: 20_000 });
  const found = async () => { for (const one of it.page.frames()) { const said = await one.locator('body').innerText({ timeout: 500 }).catch(() => ''); if (said.includes(text)) return true; } return false; };
  for (let n = 0; n < 40; n += 1) { if (await found()) return true; await it.page.waitForTimeout(250); }
  return false;
}

const project = { full_name: 'jshttp/vary', private: false, default_branch: 'master' };
before(async () => {
  it = await opener.open({
    query: 'open',
    // GitHub's own answers may be limited where the tests run. What git fetches is real.
    before: (page) => page.route('https://api.github.com/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      const secret = route.request().headers().authorization;
      if (/^\/repos\/jshttp\/vary(\/contents\/.*|\/commits\/.*)?$/.test(pathname)) return route.fulfill({ headers, status: pathname.includes('/contents/') ? 404 : 200, json: pathname.includes('/commits/') ? { sha: '4067e646233fbc8ec9e7a9cd78d6f063c6fdc17e' } : project });
      if (pathname.startsWith('/repos/jshttp/vary/')) return route.continue();
      if (/^\/repos\/me\/hidden(\/commits\/[^/]+)?$/.test(pathname) && secret) return route.fulfill({ headers, status: 200, json: { ...project, private: true, default_branch: 'main' } });
      return route.fulfill({ headers, status: 404, json: {} });
    }),
  });
});
after(async () => { assert.deepEqual(it.errors, []); await it.close(); });

test('a page is served as it is, from a drop', async () => {
  const body = '<!doctype html><title>x</title><h1>Käse from a file</h1>';
  await it.page.evaluate((text) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], 'My page.html', { type: 'text/html' }));
    const store = document.querySelector('.apps-store');
    for (const kind of ['dragenter', 'dragover', 'drop']) store.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, body);
  await it.page.waitForFunction(() => os.records.get('apps', 'my-page'), null, { timeout: 20_000 });
  assert.equal((await record('my-page')).name, 'My page');
  assert.ok(await shown('my-page', 'Käse from a file'));
  assert.ok(!(await names('/home/me/apps')).some((name) => name.startsWith('.inst')));
});

test('a React file gets its packages, is built and served', async () => {
  await write('/home/me/counter.tsx', `import { useState } from 'react';
import { clsx } from 'clsx';
type Props = { start?: number };
export default function Counter({ start = 3 }: Props) {
  const [n] = useState<number>(start);
  return <p className={clsx('a', n > 1 && 'b')}>Counted to {n} — ☃</p>;
}`);
  assert.deepEqual(await it.act('install', { source: 'file:/home/me/counter.tsx' }), { ok: true, app: 'counter' });
  assert.ok(await shown('counter', 'Counted to 3 — ☃'));
});

test('a React file with a mistake says where it is', async () => {
  await write('/home/me/bad.jsx', 'export default () => <p>never closed');
  const answer = await it.act('install', { source: 'file:/home/me/bad.jsx' });
  assert.match(answer.message, /bad\.jsx/);
  assert.equal((await names('/home/me/apps')).includes('bad'), false);
});

test('a folder with only an index.html, and an app in its own folder', async () => {
  await write('/home/me/site/index.html', '<h1>A whole site</h1>');
  await write('/home/me/site/sub/index.html', 'sub');
  assert.ok((await it.act('install', { source: 'file:/home/me/site' })).ok);
  assert.ok(await shown('site', 'A whole site'));
  await write('/home/me/apps/own/package.json', '{ "name": "own", "main": "i.js", "dependencies": { "ms": "2.1.3" } }');
  await write('/home/me/apps/own/i.js', "console.log(require('ms')('2 days'))");
  assert.deepEqual(await it.act('install', { source: 'file:/home/me/apps/own' }), { ok: true, app: 'own' });
  const { program } = await it.act('open', { app: 'own' });
  await it.page.waitForFunction((id) => os.programs.text(id).includes('172800000'), program);
  await it.act('uninstall', { app: 'own' });
  assert.deepEqual(await names('/home/me/apps/own'), ['i.js', 'package.json']);
});

test('GitHub: what isn’t there, what has nothing to start, and the token', async () => {
  assert.match((await it.act('install', { source: 'github:me/hidden' })).message, /connect your GitHub account/);
  const going = it.act('install', { source: 'github:jshttp/vary#v1.1.2' });
  await it.page.locator('.question').getByRole('button', { name: 'Allow' }).click();
  assert.match((await going).message ?? 'installed', /nothing in jshttp\/vary to start|isn’t in it|is a native program|installed/);
  await it.page.evaluate(() => os.permissions.secrets.set('github', 'made-up-token'));
  const hidden = it.act('install', { source: 'github:me/hidden' });
  await it.page.locator('.question').getByRole('button', { name: 'Allow' }).click();
  assert.match((await hidden).message, /didn’t give out the project/);
  assert.deepEqual((await names('/home/me/apps')).filter((name) => name.startsWith('.')), []);
});
