// Built from canon/harbour-os/starting.md: Starting and Commands in a real browser, with the real runtime and
// stand-ins for the other parts. `node starting/test/starting.browser.js [FOLDER-FOR-SCREENSHOTS]`
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { assemble } from '../try/assemble.js';

const shots = process.argv[2];
const folder = assemble();
const { handle } = await import(path.join(folder, 'starting', 'server.js'));

/** What stands where the server is: ours, or first what the old Harbour OS left behind. */
let old = null;
const server = http.createServer((req, res) => (old?.(req, res) ? undefined : handle(req, res)));
await new Promise((done) => server.listen(0, done));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

async function visit({ before, ...options } = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
  const page = await context.newPage();
  await before?.(page, context);
  return { context, page };
}
const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
const ready = (page) => page.waitForFunction(() => window.tried?.starting.state().ready, null, { timeout: 45_000 });
const card = async (page) => {
  await page.waitForSelector('.starting-card', { timeout: 45_000 });
  return page.locator('.starting-card').innerText();
};

const checks = {
  async 'first visit, welcome, commands, reload'() {
    const { context, page } = await visit({ viewport: { width: 1280, height: 800 } });
    await page.goto(url);
    await page.waitForSelector('.starting-welcome', { timeout: 45_000 });
    await shot(page, 'welcome');
    assert.deepEqual(await page.locator('.starting-buttons button').allTextContents(), ['Open a terminal', 'Play a game', 'Write a note', 'Try an example with a page', 'Open the store']);
    // Running a line needs the real engine and the real commands. With a stand-in for either, that step is left out.
    const build = (...names) => fs.readFileSync(path.join(folder, ...names, 'build.js'), 'utf8');
    const real = fs.existsSync(path.join(folder, 'runtime', 'node-in-a-tab')) && build('commands') !== build('starting', 'try', 'parts', 'commands');
    if (!real) console.log('     (no real engine and commands, so no line is run)');
    const ran = real && await page.evaluate(async () => {
      const run = await window.tried.runtime.run({ command: 'node', args: ['/home/me/.harbour-os/lib/run-line.cjs'], folder: '/home/me', env: { HARBOUR_LINE: encodeURIComponent("printf 'a\\nb\\n' | grep -c .; which sed") }, size: { cols: 80, rows: 24 } });
      let text = '';
      run.onOutput((more) => (text += more));
      return { code: (await run.ended).code, text };
    });
    if (real) assert.deepEqual([ran.code, ran.text.split(/\r?\n/).filter(Boolean)], [0, ['2', '/home/me/.harbour-os/bin/sed']]);
    await page.getByRole('button', { name: 'Open a terminal' }).click();
    await page.waitForFunction(() => !document.querySelector('.starting-welcome') && document.querySelector('.desktop-window pre')?.textContent.includes('❯'));
    await page.waitForFunction(() => / opened$/.test(document.querySelector('.starting-heard').textContent));
    await page.evaluate(() => window.tried.files.save());
    await page.reload();
    await page.waitForFunction(() => window.tried?.records.all('programs').some((p) => p.state === 'running'), null, { timeout: 45_000 });
    assert.equal(await page.locator('.desktop-window').count(), 1);
    assert.equal(await page.locator('.starting-welcome').count(), 0);
    assert.equal(await page.locator('.starting-line').isHidden(), true);
    await context.close();
  },

  async 'a ship comes in, and the water sinks into the dock'() {
    const { context, page } = await visit({ viewport: { width: 1280, height: 800 } });
    // The commands are held back, so that the desktop isn't ready yet.
    let release;
    await page.route('**/assets/commands-*.json', async (route) => { await new Promise((done) => (release = done)); await route.continue(); });
    await page.goto(url);
    await page.waitForSelector('.starting-harbour .starting-ship[transform]', { state: 'attached' });
    const ship = () => page.evaluate(() => document.querySelector('.starting-ship').getAttribute('transform').match(/translate\(([\d.-]+) ([\d.-]+)/).slice(1).map(Number));
    const early = await ship();
    await page.waitForTimeout(2500);
    const later = await ship();
    assert.ok(later[0] > early[0] && later[0] < 640, `it comes in, and waits short of the middle: ${early} ${later}`);
    assert.equal(await page.locator('.starting-drop').getAttribute('opacity'), '0');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.starting-harbour')).pointerEvents), 'none');
    await shot(page, 'ship-sailing');
    release();
    await ready(page);
    // Nothing waits for it: Welcome is there while the water still sinks, and lies in front.
    await page.waitForSelector('.starting-welcome');
    assert.equal(await page.locator('.starting-harbour').count(), 1);
    await page.waitForFunction(() => document.querySelector('.starting-holes rect'));
    await page.waitForFunction(() => Number(document.querySelector('.starting-drop')?.style.opacity) > 0);
    await shot(page, 'ship-anchoring');
    // Where the water lies in the end: on the top of the dock.
    await page.waitForFunction(() => document.querySelector('.starting-top.starting-flat') && / 744\.0L/.test(document.querySelector('.starting-top').getAttribute('d')));
    await page.waitForFunction(() => !document.querySelector('.starting-harbour'), null, { timeout: 5000 });
    await context.close();
  },

  async 'until the desktop can be used it isn’t shown, and a slow start says so'() {
    const { context, page } = await visit({ viewport: { width: 1280, height: 800 } });
    let release;
    await page.route('**/assets/commands-*.json', async (route) => { await new Promise((done) => (release = done)); await route.continue(); });
    await page.goto(url);
    await page.waitForSelector('.desktop-dock', { state: 'attached' });
    assert.equal(await page.locator('.desktop-dock').isVisible(), false);
    const line = page.locator('.starting-line');
    assert.equal(await line.innerText(), 'Putting the commands in place');
    await page.waitForSelector('.starting-line p', { timeout: 15_000 });
    assert.match(await line.innerText(), /Still waiting for the commands.*Nothing is lost/);
    assert.equal(await line.locator('button').count(), 0);
    await page.waitForSelector('.starting-line button', { timeout: 25_000 });
    assert.match(await page.evaluate(() => window.tried.starting.state().stage), /Nothing has moved for \d+ seconds\..*Nothing is lost/);
    release();
    await ready(page);
    assert.equal(await page.locator('.starting-line button').count(), 0);
    assert.equal(await page.locator('.desktop-dock').isVisible(), true);
    await context.close();
  },

  async 'less movement: the ship lies still, and is gone once the desktop is ready'() {
    const { context, page } = await visit({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    let release;
    await page.route('**/assets/commands-*.json', async (route) => { await new Promise((done) => (release = done)); await route.continue(); });
    await page.goto(url);
    await page.waitForSelector('.starting-harbour .starting-ship[transform]', { state: 'attached' });
    const drawn = () => page.evaluate(() => [...document.querySelectorAll('.starting-ship, .starting-top')].map((one) => one.getAttribute('transform') ?? one.getAttribute('d')));
    const first = await drawn();
    assert.match(first[0], /^translate\(640\.0 /);
    await page.waitForTimeout(1000);
    assert.deepEqual(await drawn(), first);
    release();
    await ready(page);
    assert.equal(await page.locator('.starting-harbour').count(), 0);
    await context.close();
  },

  async 'no ship over the card of a failed start'() {
    const { context, page } = await visit();
    await page.route('**/assets/commands-*.json', (route) => route.abort());
    await page.goto(url);
    await card(page);
    assert.equal(await page.locator('.starting-harbour:visible').count(), 0);
    await context.close();
  },

  async '/stack: there at once, without a word and without Welcome'() {
    const { context, page } = await visit({ viewport: { width: 1280, height: 800 } });
    // Neither the desktop's script nor its styles have come.
    let release;
    const held = new Promise((done) => (release = done));
    await page.route(/\/assets\//, async (route) => { await held; await route.continue(); });
    await page.goto(`${url}stack`, { waitUntil: 'commit' });
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length);
    assert.equal(await page.title(), 'The Stack');
    assert.equal(await page.locator('#stack-page').isVisible(), true);
    release();
    await ready(page);
    assert.equal(await page.locator('.starting-welcome').count(), 0);
    assert.equal(await page.locator('.starting-harbour').count(), 0);
    assert.equal(await page.locator('.desktop-window').count(), 0);
    await page.locator('#stack-page .stack-open').first().click();
    await page.waitForSelector('.desktop-window #stack-page');
    assert.equal(await page.locator('.starting-welcome').count(), 0);
    await context.close();
  },

  async 'phone, dark: every button of Welcome is in sight'() {
    const { context, page } = await visit({ viewport: { width: 375, height: 700 }, colorScheme: 'dark', deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await page.goto(url);
    await page.waitForSelector('.starting-welcome', { timeout: 45_000 });
    await shot(page, 'welcome-phone-dark');
    assert.deepEqual(await page.locator('.starting-buttons button').allTextContents(), ['Play a game', 'Write a note', 'Try an example with a page', 'Open the store', 'Open a terminal']);
    assert.equal(await page.locator('html').getAttribute('data-look'), 'dark');
    for (const button of await page.locator('.starting-buttons button').all()) assert.ok(await button.evaluate((b) => b.getBoundingClientRect().bottom <= b.closest('.starting-welcome').getBoundingClientRect().bottom), 'a button is cut off');
    await context.close();
  },

  async 'a newer version is offered, and the page can be installed'() {
    const { context, page } = await visit({ before: (page) => page.route('**/api/version', (route) => route.fulfill({ json: { version: 'newer' } })) });
    await page.goto(url);
    await page.waitForSelector('.desktop-notice', { timeout: 45_000 });
    assert.match(await page.locator('.desktop-notice').innerText(), /new version/);
    const session = await context.newCDPSession(page);
    const { errors } = await session.send('Page.getAppManifest');
    assert.deepEqual(errors, []);
    const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
    // A browser context of a test is like a private window, which can't install anything.
    assert.deepEqual(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito'), []);
    await context.close();
  },

  async 'a page without its headers'() {
    const { context, page } = await visit();
    await page.route(url, async (route) => {
      const response = await route.fetch();
      const headers = response.headers();
      delete headers['cross-origin-embedder-policy'];
      await route.fulfill({ response, headers });
    });
    await page.goto(url);
    assert.match(await card(page), /without the headers/);
    await shot(page, 'card-headers');
    await context.close();
  },

  async 'a browser that can not'() {
    const { context, page } = await visit({ viewport: { width: 375, height: 667 }, colorScheme: 'dark', before: (page) => page.addInitScript(() => Object.defineProperty(window, 'crossOriginIsolated', { get: () => false })) });
    await page.goto(url);
    assert.match(await card(page), /can’t run Harbour OS[\s\S]*Chrome and Edge/);
    await shot(page, 'card-browser-phone-dark');
    await context.close();
  },

  async 'a runtime that can not be reached'() {
    const { context, page } = await visit({ before: (page, context) => context.route(/node-in-a-tab\.js/, (route) => route.abort()) });
    await page.goto(url);
    assert.match(await card(page), /couldn’t be reached[\s\S]*Check your network/);
    assert.equal(await page.locator('.starting-card button').count(), 1);
    await shot(page, 'card-unreachable');
    await context.close();
  },
};

/** The old Harbour OS's worker, which keeps the old page and serves it for ever. */
async function oldWorker(keepsPage) {
  const worker = `self.addEventListener('install', (e) => e.waitUntil(caches.open('old').then((c) => c.add('/')).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { ${keepsPage ? "if (e.request.mode === 'navigate') e.respondWith(caches.match('/'));" : ''} });`;
  old = (req, res) => {
    const body = req.url === '/harbour-sw.js' ? [worker, 'text/javascript'] : req.url === '/' ? ['<title>Old</title><script>navigator.serviceWorker.register("/harbour-sw.js")</script>', 'text/html'] : null;
    if (body) res.writeHead(200, { 'Content-Type': body[1], 'Cache-Control': 'no-cache' }).end(body[0]);
    return Boolean(body);
  };
  const { context, page } = await visit();
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  old = null;
  await page.reload().catch(() => {});
  await page.waitForFunction(() => window.tried?.starting.state().ready && !navigator.serviceWorker.controller, null, { timeout: 45_000 });
  assert.deepEqual(await page.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, await caches.has('old')]), [0, false]);
  await context.close();
}

let failed = 0;
const run = async (name, check) => {
  try {
    await check();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}\n${error.stack}`);
  }
};
await Promise.all(Object.entries(checks).map(([name, check]) => run(name, check)));
// These change what the server answers, so one at a time.
await run('an old worker that lets the page through', () => oldWorker(false));
await run('an old worker that keeps the old page', () => oldWorker(true));

await browser.close();
server.close();
fs.rmSync(folder, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
