// The whole way of signing in with GitHub, in a real browser: the built desktop, its own server, and a pretend GitHub.
// Needs `npm run build` before, and the internet for the runtime. `node --test permissions/test/github.browser.js`
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { pretendGithub } from './stand-ins/github.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const gh = pretendGithub();
let browser;
let context;
let page;
let server;
let url;
const kept = () => page.evaluate(() => JSON.parse(localStorage['harbour-os-3-permissions']));
const run = (name, input) => page.evaluate(([n, i]) => harbour.do(n, i), [name, input]);
async function until(fn, seconds = 20) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Waited in vain for ${fn}`);
    await new Promise((done) => setTimeout(done, 150));
  }
}
/** Presses something that opens GitHub's page, and gives that page. */
const opens = async (button) => {
  const [small] = await Promise.all([context.waitForEvent('page'), button.click()]);
  await small.waitForLoadState().catch(() => {});
  return small;
};
/** Which of GitHub's pages were opened, in their order. */
const asked = () => gh.it.asked.map(({ path }) => /(authorize|installations\/new)$/.exec(path)?.[1].split('/').at(-1)).filter(Boolean);
const ready = () => until(() => page.evaluate(async () => window.harbour && (await harbour.do('status')).ready === true).catch(() => false), 40);

before(async () => {
  const at = `http://localhost:${await gh.listen()}`;
  Object.assign(process.env, { TEST_GITHUB: at, GITHUB_APP_CLIENT_ID: 'Iv1.pretend', GITHUB_APP_CLIENT_SECRET: 'pretend-secret' });
  // As hosting.md says it is started: `node server.js`, on the port in `PORT`.
  const free = createServer().listen(0);
  await new Promise((done) => free.once('listening', done));
  const { port } = free.address();
  await new Promise((done) => free.close(done));
  server = spawn(process.execPath, ['server.js'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'inherit', 'inherit'] });
  url = `http://localhost:${port}/`;
  await until(() => fetch(url).then(() => true, () => false));
  gh.it.back = `${url}auth/github/callback`;
  browser = await chromium.launch();
  context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
  context.setDefaultTimeout(15_000);
  await context.route('https://api.github.com/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    const { pathname, search } = new URL(route.request().url());
    const answer = await fetch(`${at}/api${pathname}${search}`, { headers: { authorization: route.request().headers().authorization ?? '' } });
    return route.fulfill({ status: answer.status, headers, contentType: 'application/json', body: await answer.text() });
  });
  page = await context.newPage();
  await page.goto(url);
  await ready();
});
after(async () => { await browser?.close(); server?.kill(); gh.close(); });

test('a clone that needs an account goes on by itself once it is connected', async () => {
  const { program } = await run('open', { app: 'terminal' });
  await run('type', { program, text: 'git clone https://github.com/ada/nobody-has-this\n' });
  await page.locator('.desktop-question').waitFor();
  // The question's first button. parts.md has it say Connect GitHub, by the record's `connect`.
  const small = await opens(page.locator('.desktop-question button.primary'));
  await small.waitForURL(/installations\/new\?state=/); // signing in came first, and there was no project yet
  assert.deepEqual(asked(), ['authorize', 'new']);
  await Promise.all([small.waitForEvent('close'), small.click('#yes')]);
  // The pretend token is of no use at the real GitHub, which says so, and that means that git has got it.
  await until(async () => /Authentication failed|not found/.test((await run('read_terminal', { program, what: 'all' })).text));
  assert.deepEqual([await page.locator('.desktop-question').count(), await page.locator('.desktop-notice').count()], [0, 0]);
  assert.equal((await kept()).account.account, 'ada');
});

test('of two tabs one renews, and what GitHub ends is said, with the same button', async () => {
  const other = await context.newPage();
  await other.goto(url);
  await other.waitForTimeout(1000);
  const renewals = () => gh.it.asked.filter(({ body }) => body.includes('grant_type=refresh_token')).length;
  const soon = () => page.evaluate(() => { const all = JSON.parse(localStorage['harbour-os-3-permissions']); all.account.ends = Date.now() + 5000; localStorage['harbour-os-3-permissions'] = JSON.stringify(all); });
  const before_ = (await kept()).browser.github;
  await soon();
  await other.waitForTimeout(1500);
  await until(async () => (await kept()).browser.github !== before_);
  assert.equal(renewals(), 1);
  assert.equal(await page.locator('.desktop-notice').count(), 0);
  gh.it.end();
  await soon();
  await other.close();
  await page.reload();
  await ready();
  await run('open', { screen: 'settings', about: 'github' });
  await page.getByText('GitHub has ended the connection to the account ada').waitFor();
  const small = await opens(page.locator('.desktop-notice').getByRole('button', { name: 'Connect GitHub' }));
  if (!small.isClosed()) await small.waitForEvent('close');
  await page.getByText('connected as ada').waitFor();
  assert.deepEqual(asked(), ['authorize', 'new', 'authorize'], 'only to sign in, this time');
});

test('a blocked window sends the page itself there and back', async () => {
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await page.getByRole('button', { name: 'Disconnect it' }).click();
  await page.evaluate(() => { window.open = () => null; });
  const was = page.url();
  const [button] = await page.getByRole('button', { name: 'Connect GitHub' }).all();
  page.on('dialog', (dialog) => dialog.accept());
  await button.click();
  await until(() => asked().length === 4);
  assert.equal(asked().at(-1), 'authorize');
  await page.waitForURL((now) => now.pathname === '/');
  await ready();
  await page.getByText('connected as ada').waitFor();
  assert.equal(new URL(page.url()).pathname, new URL(was).pathname);
});
