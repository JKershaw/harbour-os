// The finished `git`, in the real runtime in Chromium, asking Permissions for a GitHub account.
// The token is made up. `npm run test:browser`, about half a minute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveOver } from '../../runtime/test/real-server.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TOKEN = 'ghp_madeUpForATest0000000000000000000';
const CLONE = 'git clone https://github.com/harbour-os-test/no-such-private-project';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

test('git asks for the account, and hears the answer', { timeout: 100_000 }, async (t) => {
  const server = await serveOver((pathname, request, { send }) => {
    if (!/^\/(permissions|commands|records)\/.+\.(js|html)$/.test(pathname)) return false; // Permissions leans on files of Commands
    send(readFileSync(join(ROOT, normalize(pathname))), TYPES[extname(pathname)] ?? 'application/octet-stream');
    return true;
  });
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    server.close();
  });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  page.on('pageerror', (error) => console.error('page:', error.message));
  page.on('console', (message) => /warning|error/.test(message.type()) && console.error('page:', message.text()));
  // GitHub says this about a project that it doesn't have, and about a private one.
  await page.route('https://api.github.com/**', (route) => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { message: 'Not Found' } }));
  await page.goto(`${server.url}permissions/test/stand-ins/page.html`);
  await page.waitForFunction(() => window.ready, null, { timeout: 40_000 });

  // Each into a folder of its own, because a clone that was interrupted leaves one behind.
  const run = (id, line = `${CLONE} ${id}`) => page.evaluate(([i, l]) => window.harbour.run(i, l), [id, line]);
  const questions = () => page.evaluate(() => window.harbour.os.records.all('questions'));
  const asked = async (id) => {
    try {
      await page.waitForFunction(() => window.harbour.os.records.all('questions').length, null, { timeout: 20_000 });
    } catch (error) {
      console.error('It printed:', await page.evaluate((i) => window.harbour.program(i).output, id));
      throw error;
    }
  };
  const gone = () => page.waitForFunction(() => !window.harbour.os.records.all('questions').length, null, { timeout: 15_000 });
  const ended = async (id) => {
    await page.waitForFunction((i) => window.harbour.program(i).code !== null, id, { timeout: 25_000 });
    return page.evaluate((i) => window.harbour.program(i), id);
  };
  const answer = (allow) => page.evaluate((yes) => window.harbour.os.controls.do('answer', { question: window.harbour.os.records.all('questions')[0].id, allow: yes }, { by: 'person' }), allow);
  const waiting = () => page.evaluate(() => window.harbour.files('/home/me/.harbour-os/ask'));

  await t.test('no account: a no at once, and a notice', async () => {
    await run('p1');
    const { code, output } = await ended('p1');
    assert.equal(code, 128, output);
    assert.match(output, /Authentication failed/);
    assert.equal((await questions()).length, 0);
  });

  await page.evaluate((token) => window.harbour.os.permissions.secrets.set('github', token), TOKEN);

  await t.test('Ctrl+C while it waits takes the question away', async () => {
    await run('p2');
    await asked('p2');
    assert.equal((await questions())[0].for, 'p2');
    await page.evaluate(() => window.harbour.type('p2', '\x03'));
    await ended('p2');
    await gone();
    assert.deepEqual(await waiting(), []);
  });

  await t.test('closing the terminal takes the question away', async () => {
    await run('p3');
    await asked('p3');
    await page.evaluate(() => window.harbour.kill('p3'));
    await gone();
  });

  await t.test('Not now', async () => {
    await run('p4');
    await asked('p4');
    await answer(false);
    const { code, output } = await ended('p4');
    assert.equal(code, 128, output);
    assert.deepEqual(await page.evaluate(() => window.harbour.os.permissions.github.git()), []);
  });

  await t.test('Allow: git gets the token, and GitHub is the one that turns it down', async () => {
    await run('p5');
    await asked('p5');
    await answer(true);
    const { code, output } = await ended('p5');
    assert.equal(code, 128, output);
    assert.ok(!output.includes(TOKEN));
    assert.equal((await page.evaluate(() => window.harbour.os.permissions.github.git()))[0].send, false);
  });

  await t.test('the next terminal has no token, only the word', async () => {
    await run('p6', 'echo "token=${GITHUB_TOKEN:-none} ask=${HARBOUR_ASK:+there}"');
    const { output } = await ended('p6');
    assert.match(output, /token=none ask=there/);
  });
});
