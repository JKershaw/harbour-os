// Desktop in a real browser, with stand-ins for the other parts. `node --test desktop/test/desktop.browser.js`
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');

let server, browser;
before(async () => { server = await serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

async function page(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true, permissions: ['clipboard-read', 'clipboard-write'], ...options });
  const p = await context.newPage();
  p.wrong = [];
  p.on('pageerror', (error) => p.wrong.push(error.stack));
  p.on('console', (message) => { if (message.type() === 'error') p.wrong.push(message.text()); });
  await p.goto(server.address);
  await p.waitForFunction('window.os');
  p.act = (name, input, from) => p.evaluate(([a, b, c]) => act(a, b, c), [name, input, from]);
  p.win = (id) => p.evaluate((one) => os.records.get('windows', one), id);
  p.wins = () => p.evaluate(() => os.records.all('windows'));
  // Measured when nothing glides any more, however busy the computer is.
  p.rect = (id) => p.evaluate(async (one) => { await new Promise(requestAnimationFrame); await Promise.all(document.getAnimations().filter((move) => move instanceof CSSTransition).map((move) => move.finished.catch(() => {}))); const { x, y, width, height } = os.desktop.element(one).querySelector('.desktop-frame-of-window').getBoundingClientRect(); return { x, y, width, height }; }, id);
  p.done = async () => { assert.deepEqual(p.wrong, []); await context.close(); };
  return p;
}
const phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const near = (a, b, by = 1.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
async function drag(p, from, to, { steps = 6, button = 'left', hold } = {}) {
  await p.mouse.move(...from); await p.mouse.down({ button }); await p.mouse.move(...to, { steps });
  if (hold) await hold();
  await p.mouse.up({ button });
  await p.waitForTimeout(60);
}

describe('Desktop', { concurrency: 4 }, () => {

test('opening, the page over its terminal, turning over, reloading', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'hello' });
  assert.equal((await p.win(id)).side, 'terminal');
  assert.deepEqual([(await p.win(id)).width, (await p.win(id)).height], [640, 480]);
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', id);
  assert.equal((await p.win(id)).loaded, true);
  assert.equal(await p.title(), 'Hello · Harbour OS');
  const frame = p.frames().find((one) => one.url().includes('/4001/'));
  await p.waitForTimeout(400);
  await frame.fill('#field', 'my work');
  await p.evaluate(() => addEventListener('message', (event) => { if (event.data?.standIn?.kind === 'seen') window.seen = event.data.standIn.seen; }));
  // Nothing moves the page in the document, so what was typed stays.
  await p.act('arrange', { window: id, side: 'terminal' });
  await p.waitForFunction(() => window.seen === false); // the page can tell that nobody sees it
  await p.act('arrange', { window: id, size: 'minimised' });
  assert.equal(await p.evaluate((one) => getComputedStyle(os.desktop.element(one)).display, id), 'none');
  await p.click('.desktop-tile');
  await p.act('open', { screen: 'files' });
  await p.act('open', { app: 'hello' });
  await p.act('arrange', { window: id, side: 'page' });
  assert.equal(await frame.inputValue('#field'), 'my work');
  assert.equal((await p.act('open', { app: 'hello' })).was_open, true);
  await p.click(`[data-window="${id}"] [title="Load the page again"]`);
  await p.waitForFunction((one) => os.records.get('windows', one).loaded, id);
  assert.equal(await p.frames().find((one) => one.url().includes('/4001/')).inputValue('#field'), '');
  // The port closes: the terminal comes back. It serves again: the page is loaded afresh.
  await p.evaluate((one) => os.programs.unserve(one, 4001), program);
  assert.equal((await p.win(id)).side, 'terminal');
  await p.evaluate((one) => os.programs.serve(one, 4001), program);
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', id);
  // Closing stops the program, at once and without a question.
  assert.deepEqual(await p.act('close', { window: id }), { ok: true, stopped: program });
  assert.equal(await p.win(id), undefined);
  await p.waitForFunction((one) => os.records.get('programs', one).state === 'stopped', program);
  await p.done();
});

test('extra pages: beside the main window, remembered, gone with the port', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(100);
  await p.click(`[data-window="${id}"] .desktop-terminal`);
  await p.evaluate((one) => os.programs.serve(one, 3000), program);
  await p.waitForFunction(() => os.records.all('windows').length === 2);
  const extra = (await p.wins()).find((one) => one.shows.port);
  assert.deepEqual(extra.shows, { program, port: 3000 });
  await p.waitForFunction((one) => os.records.get('windows', one).loaded, extra.id);
  assert.equal(await p.evaluate((one) => os.desktop.title(one), extra.id), 'Shop 3000');
  // Without the star it gets no shared memory, because it begins at one address and ends at another.
  assert.match(await p.evaluate((one) => os.desktop.frame(one).allow, extra.id), /cross-origin-isolated \*(;|$)/);
  await p.waitForTimeout(400);
  const [a, b] = [await p.rect(id), await p.rect(extra.id)];
  assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x, 'side by side');
  for (const one of [a, b]) assert.ok(one.x >= 0 && one.x + one.width <= 1280, JSON.stringify(one));
  // The keyboard stays where the person was typing.
  await p.keyboard.type('ls');
  assert.deepEqual(await p.evaluate(() => os.programs.typed.map((one) => one[1]).join('')), 'ls');
  assert.equal(await p.locator('.desktop-tile').count(), 1);
  assert.equal(await p.evaluate(([one]) => os.desktop.windowOf(one, 3000), [program]), extra.id);
  await p.act('arrange', { window: extra.id, x: 100, y: 50 });
  await p.evaluate((one) => os.programs.unserve(one, 3000), program);
  assert.equal(await p.win(extra.id), undefined);
  await p.evaluate((one) => os.programs.serve(one, 3000), program);
  await p.waitForFunction(() => os.records.all('windows').length === 2);
  assert.equal((await p.wins()).find((one) => one.shows.port).x, 100);
  // Closing it stops nothing, and it can be opened again.
  assert.equal((await p.act('close', { window: (await p.wins()).find((one) => one.shows.port).id })).stopped, null);
  const again = await p.act('open', { port: 3000 });
  assert.equal(again.ok, true); assert.equal(again.was_open, false); assert.equal(again.program, program);
  const none = await p.act('open', { port: 9 });
  assert.equal(none.code, 'not_found');
  await p.done();
});

test('a page that leads to another port gives it its window', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'hello' });
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', id);
  await p.waitForTimeout(400);
  await p.frames().find((one) => one.url().includes('/4001/')).click('#b');
  await p.waitForTimeout(50);
  await p.evaluate((one) => os.programs.serve(one, 4100), program);
  await p.waitForFunction((one) => os.desktop.frame(one).src.includes('/4100/'), id);
  assert.equal((await p.wins()).length, 1);
  assert.equal(await p.evaluate((one) => os.desktop.windowOf(one, 4100), program), id);
  await p.done();
});

test('links that programs open, and signing in', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.evaluate(() => { for (const fn of os.links) fn('http://localhost:5000/deep?x=1'); });
  await p.waitForTimeout(200);
  assert.equal(await p.locator('.desktop-notice').count(), 0);
  await p.evaluate((one) => os.programs.serve(one, 5000), program);
  await p.waitForFunction(() => os.records.all('windows').find((one) => one.shows.port === 5000)?.loaded);
  assert.ok((await p.evaluate(() => os.desktop.frame(os.records.all('windows').find((one) => one.shows.port).id).src)).endsWith('/deep?x=1'));
  // A way back for signing in is no page, and gets no window.
  await p.evaluate((one) => {
    os.programs.serve(one, 5001);
    for (const fn of os.programs.signs) fn({ program: one, signIn: { port: 5001, site: 'claude.ai', address: 'https://claude.ai/?redirect_uri=http://localhost:5001/back' } });
  }, program);
  await p.waitForTimeout(700);
  assert.equal((await p.wins()).length, 2);
  const strip = p.locator(`[data-window="${id}"] .desktop-sign`);
  assert.match(await strip.innerText(), /wants you to sign in at claude\.ai/);
  const [tab] = await Promise.all([p.context().waitForEvent('page'), strip.getByText('Open the page').click()]);
  await tab.close();
  assert.equal(await strip.locator('input').getAttribute('autocomplete'), 'one-time-code'); // so that no AI can read it
  await strip.locator('input').fill('hello');
  await strip.getByText('Finish signing in').click();
  assert.match(await strip.innerText(), /That isn’t the address/);
  await strip.locator('input').fill('http://localhost:5001/back?bad');
  await strip.getByText('Finish signing in').click();
  await strip.getByText('The program answered: 400').waitFor();
  await strip.locator('input').fill('http://localhost:5001/back?code=1');
  await strip.getByText('Finish signing in').click();
  await strip.getByText('Signed in').waitFor();
  await p.done();
});

test('the strip takes the way with a code, or the other one after 8 seconds', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.evaluate(() => { window.opened = []; window.open = (address) => { opened.push(address); }; });
  const FIRST = 'https://claude.com/a?redirect_uri=http://localhost:5001/back&state=s1', CODE = 'https://claude.com/a?redirect_uri=https://x.org/back&state=s1';
  const tell = (more) => p.evaluate(([one, signIn]) => { for (const fn of os.programs.signs) fn({ program: one, signIn }); }, [program, more && { port: 5001, site: 'claude.com', address: FIRST, ...more }]);
  const strip = p.locator(`[data-window="${id}"] .desktop-sign`), button = strip.getByText('Open the page', { exact: true });
  await tell({ lastStep: { host: 'platform.claude.com', by: 'Anthropic', relay: null } });
  assert.match(await strip.innerText(), /wants you to sign in at claude\.com\.\s+Open the page$/);
  assert.ok(await button.isDisabled());
  await tell({ lastStep: { host: 'platform.claude.com', by: 'Anthropic', relay: true } });
  assert.match(await strip.innerText(), /What .+ asks Anthropic goes through our server\. It is encrypted from this tab to Anthropic, so our server can’t read it\./);
  await tell({ withCode: CODE, lastStep: { host: 'platform.claude.com', by: 'Anthropic', relay: false } });
  assert.match(await strip.innerText(), /At the end you get a code\. Copy it, come back and paste it here\.\s+This can’t be finished here: platform\.claude\.com doesn’t answer web pages\. With an API key it works\./);
  assert.ok(!/localhost/.test(await strip.innerText()));
  await button.click();
  assert.deepEqual(await p.evaluate(() => opened), [CODE]);
  assert.equal(await strip.locator('input').getAttribute('autocomplete'), 'one-time-code');
  await strip.locator('input').fill('abc#s1');
  await tell({ withCode: CODE });
  assert.equal(await strip.locator('input').inputValue(), 'abc#s1', 'nothing goes that somebody is typing');
  await strip.getByText('Finish signing in').click();
  await strip.getByText('Signed in').waitFor();
  assert.equal(await p.evaluate(() => os.programs.finished), 'abc#s1');
  await tell(null);
  assert.equal(await strip.isVisible(), false);
  // None is printed for 8 seconds, and then one is after all.
  await tell({});
  await p.waitForTimeout(7000);
  assert.ok(await button.isDisabled());
  await strip.getByText('your browser may say that it can’t reach localhost').waitFor({ timeout: 2500 });
  await tell({ withCode: CODE });
  assert.match(await strip.innerText(), /At the end you get a code/);
  await tell(null);
  // Once it was pressed, the first one stays.
  await tell({});
  await p.waitForTimeout(8200);
  await button.click();
  await tell({ withCode: CODE });
  assert.equal(await p.evaluate(() => opened.at(-1)), FIRST);
  assert.match(await strip.innerText(), /can’t reach localhost/);
  // Sent away it stays away.
  await strip.getByLabel('Dismiss').click();
  await tell({ withCode: CODE, lastStep: { host: 'platform.claude.com', by: 'Anthropic', relay: true } });
  assert.equal(await strip.isVisible(), false);
  await p.done();
});

test('moving, sizing, halves, maximising, and the edges of a terminal', async () => {
  const p = await page();
  const { window: id } = await p.act('open', { screen: 'files' });
  await p.waitForTimeout(300);
  let at = await p.rect(id);
  await drag(p, [at.x + 100, at.y + 15], [at.x + 160, at.y + 45], { hold: async () => assert.equal(await p.evaluate(() => document.querySelector('.desktop').classList.contains('desktop-dragging')), true) });
  let now = await p.rect(id);
  near(now.x, at.x + 60); near(now.y, at.y + 30);
  assert.match(await p.locator('.desktop-notice').innerText(), /edge/);
  at = now;
  await drag(p, [at.x + at.width, at.y + at.height / 2], [at.x + at.width + 50, at.y + at.height / 2]);
  near((await p.rect(id)).width, at.width + 50);
  await drag(p, [at.x, at.y], [at.x + 2000, at.y + 2000]);
  now = await p.win(id);
  assert.deepEqual([now.width, now.height], [200, 150]);
  await p.act('arrange', { window: id, x: 300, y: 100, width: 640, height: 480 });
  await p.waitForTimeout(300);
  // Halves, and back to the old size.
  await drag(p, [400, 115], [1, 300], { steps: 10, hold: async () => assert.equal(await p.locator('.desktop-outline').isVisible(), true) });
  await p.waitForTimeout(300);
  now = await p.rect(id);
  assert.deepEqual([now.x, now.y, now.width, now.height].map(Math.round), [0, 0, 640, 744]);
  await drag(p, [100, 15], [500, 200], { steps: 10 });
  near((await p.win(id)).height, 480);
  near((await p.win(id)).width, 640);
  // Double click, and it goes on filling the space.
  at = await p.rect(id);
  await p.mouse.dblclick(at.x + 100, at.y + 15);
  await p.waitForTimeout(350);
  now = await p.rect(id);
  assert.deepEqual([now.x, now.y, now.width, now.height].map(Math.round), [0, 0, 1280, 744]);
  await p.setViewportSize({ width: 1100, height: 700 });
  await p.act('view', { x: 500, y: 300, zoom: 0.8 });
  await p.waitForTimeout(350);
  now = await p.rect(id);
  assert.deepEqual([now.x, now.y, now.width, now.height].map(Math.round), [0, 0, 1100, 644]);
  await p.mouse.dblclick(100, 15);
  await p.waitForTimeout(100);
  assert.equal((await p.win(id)).size, 'normal');
  // With a terminal in front a mouse finds only the corners.
  await p.act('view', { x: 0, y: 0, zoom: 1 });
  await p.act('close', { window: id });
  const { window: term } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(300);
  at = await p.rect(term);
  await p.mouse.click(at.x + 100, at.y + 15); await p.keyboard.type('w');
  assert.equal(await p.evaluate(() => os.programs.typed.at(-1)[1]), 'w', 'a click on the title bar leaves the keyboard with the terminal');
  const what = (x, y) => p.evaluate(([a, b]) => document.elementFromPoint(a, b).className, [x, y]);
  assert.doesNotMatch(String(await what(at.x + 2, at.y + 200)), /edge/);
  assert.match(String(await what(at.x + 2, at.y + 2)), /edge-nw/);
  await p.done();
});

test('what `open` shows is a page in one window, and a terminal keeps its window for itself', async () => {
  const p = await page();
  const start = (opened) => p.evaluate((what) => {
    const { program, window } = os.programs.start('terminal');
    os.records.change('programs', program, { opened: what });
    return { program, window };
  }, opened);
  const windowsOf = (program) => p.evaluate((id) => os.records.all('windows').filter(({ shows }) => shows.program === id).map(({ id: one, shows, side }) => [one, shows.port, side]), program);
  const shown = await start('page');
  await p.waitForTimeout(100);
  await p.evaluate((id) => os.programs.serve(id, 4101), shown.program);
  await p.waitForTimeout(900);
  assert.deepEqual(await windowsOf(shown.program), [[shown.window, undefined, 'page']]);
  const job = await start('terminal');
  await p.waitForTimeout(100);
  await p.evaluate((id) => os.programs.serve(id, 4102), job.program);
  await p.waitForTimeout(900);
  assert.equal((await windowsOf(job.program)).length, 2);
  await p.done();
});

test('the surface: dragging, the wheel, zooming around the pointer, the middle button', async () => {
  const p = await page();
  const { window: id } = await p.act('open', { screen: 'files' });
  await p.waitForTimeout(300);
  let at = await p.rect(id);
  await drag(p, [100, 600], [160, 650]);
  let now = await p.rect(id);
  near(now.x, at.x + 60); near(now.y, at.y + 50);
  await p.mouse.move(100, 600); await p.mouse.wheel(0, 50); await p.waitForTimeout(50);
  near((await p.rect(id)).y, at.y);
  await drag(p, [600, 300], [640, 300], { button: 'middle' });
  near((await p.rect(id)).x, at.x + 100);
  const before = await p.act('view', {});
  await p.mouse.move(200, 200);
  await p.keyboard.down('Control'); await p.mouse.wheel(0, -100); await p.keyboard.up('Control');
  await p.waitForTimeout(50);
  const zoomed = await p.act('view', {});
  assert.ok(zoomed.zoom > before.zoom);
  near(before.x + 200 / before.zoom, zoomed.x + 200 / zoomed.zoom, 2);
  await p.click('.desktop-figure'); await p.waitForTimeout(300);
  assert.equal((await p.act('view', {})).zoom, 1);
  assert.equal((await p.act('view', { zoom: 9 })).zoom, 3);
  assert.equal((await p.act('view', { zoom: 0.01 })).zoom, 0.25);
  // Under 75% a press goes to the window at 100%, and does nothing in it.
  await p.act('view', { window: id });
  await p.act('view', { zoom: 0.5 }); await p.waitForTimeout(350);
  const button = await p.locator(`[data-window="${id}"] [title="Close"]`).boundingBox();
  await p.mouse.click(button.x + 5, button.y + 5); await p.waitForTimeout(350);
  assert.equal((await p.act('view', {})).zoom, 1);
  assert.ok(await p.win(id));
  await p.done();
});

test('Show all, Tidy up and Put them back', async () => {
  const p = await page();
  for (const screen of ['files', 'store', 'settings', 'activity']) await p.act('open', { screen });
  await p.act('arrange', { window: (await p.wins())[0].id, x: 3000, y: 900 });
  await p.act('view', { x: 40, y: 10 });
  await p.waitForTimeout(400);
  const before = await p.wins(), view = await p.act('view', {});
  await p.click('[title="Show all"]'); await p.waitForTimeout(350);
  const rects = await Promise.all(before.map((one) => p.rect(one.id)));
  for (const a of rects) assert.ok(a.x >= 39 && a.y >= 39 && a.x + a.width <= 1241 && a.y + a.height <= 705, JSON.stringify(a));
  rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => assert.ok(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1)));
  assert.deepEqual(await p.wins(), before);
  assert.equal(await p.getAttribute('[title="Show all"]', 'aria-pressed'), 'true');
  await p.keyboard.press('Escape'); await p.waitForTimeout(350);
  assert.deepEqual(await p.act('view', {}), view);
  await p.click('[title="Show all"]'); await p.waitForTimeout(350);
  const first = await p.rect(before[0].id);
  await p.mouse.click(first.x + first.width / 2, first.y + first.height / 2); await p.waitForTimeout(400);
  const there = await p.rect(before[0].id);
  assert.ok(there.x >= 0 && there.x + there.width <= 1280 && Math.round(there.width) === 640);
  const front = (await p.wins()).sort((a, b) => b.layer - a.layer)[0].id;
  assert.equal(front, before[0].id);
  await p.click('[title="Tidy up"]'); await p.waitForTimeout(400);
  assert.match(await p.locator('.desktop-notice').last().innerText(), /Put them back/);
  assert.notDeepEqual((await p.wins()).map((one) => one.x), before.map((one) => one.x));
  await p.click('.desktop-dock [title="Put them back"]'); await p.waitForTimeout(400);
  assert.deepEqual((await p.wins()).map(({ x, y }) => [x, y]), before.map(({ x, y }) => [x, y]));
  assert.equal((await p.wins()).sort((a, b) => b.layer - a.layer)[0].id, front);
  await p.done();
});

test('the terminal: selecting while zoomed, copy, paste, text size, links, reading', async () => {
  const p = await page();
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(200);
  const size = await p.evaluate((one) => os.programs.sizes.get(one), program);
  assert.ok(size.cols > 60 && size.rows > 15, JSON.stringify(size));
  assert.equal(await p.evaluate(() => document.activeElement.className), 'xterm-helper-textarea');
  await p.evaluate((one) => os.programs.print(one, '\x1b[2J\x1b[Halpha beta gamma\r\nsecond line\r\n'), program);
  for (const zoom of [1, 1.5, 0.8]) {
    await p.act('view', { window: id }); await p.act('view', { x: (await p.win(id)).x - 20, y: (await p.win(id)).y - 20, zoom });
    await p.waitForTimeout(350);
    const cell = await p.evaluate(() => { const box = document.querySelector('.xterm-screen').getBoundingClientRect(); return { x: box.left, y: box.top, w: box.width, h: box.height }; });
    const w = cell.w / size.cols, y = cell.y + (cell.h / size.rows) / 2;
    await drag(p, [cell.x + 6 * w + 1, y], [cell.x + 10 * w - 1, y]);
    await p.keyboard.press('Control+c');
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), 'beta', `at ${zoom}`);
    await p.evaluate(() => navigator.clipboard.writeText(''));
  }
  await p.act('view', { x: 0, y: 0, zoom: 1 });
  const typed = () => p.evaluate(() => os.programs.typed.splice(0).map((one) => one[1]).join(''));
  await typed();
  await p.keyboard.press('Control+c');
  assert.equal(await typed(), '\x03');
  await p.evaluate(() => navigator.clipboard.writeText('one\ntwo'));
  await p.keyboard.press('Control+v'); await p.waitForTimeout(100);
  assert.equal(await typed(), 'one\rtwo');
  const box = await p.rect(id);
  await p.mouse.move(box.x + 200, box.y + 200);
  await p.keyboard.down('Control'); await p.mouse.wheel(0, -100); await p.keyboard.up('Control'); await p.waitForTimeout(150);
  await p.waitForFunction(([one, cols]) => os.programs.sizes.get(one).cols < cols, [program, size.cols], { timeout: 5000 });
  assert.equal((await p.act('view', {})).zoom, 1);
  // A link over two lines, and one to localhost.
  await p.evaluate((one) => os.programs.print(one, `\x1b[2J\x1b[Hsee http://localhost:3000/${'a'.repeat(100)}/end now\r\nlast sk-secret-123 word\r\n`), program);
  await p.evaluate((one) => os.programs.serve(one, 3000), program);
  await p.waitForFunction(() => os.records.all('windows').length === 2);
  await p.act('arrange', { window: id, front: true }); await p.waitForTimeout(400);
  const screen = await p.evaluate(() => { const one = document.querySelector('.xterm-screen').getBoundingClientRect(); return { x: one.left, y: one.top, h: one.height }; });
  const rows = (await p.evaluate((one) => os.programs.sizes.get(one), program)).rows;
  await p.mouse.move(screen.x + 20, screen.y + screen.h / rows * 1.5); await p.waitForTimeout(100);
  await p.mouse.click(screen.x + 24, screen.y + screen.h / rows * 1.5);
  await p.waitForFunction(() => os.desktop.frame(os.records.all('windows').find((one) => one.shows.port).id).src.endsWith('/end'));
  const read = await p.act('read_terminal', { program, what: 'screen', last: 1 });
  assert.equal(read.text, 'last •••• word');
  assert.match((await p.act('read_terminal', { program, what: 'all' })).text, /alpha beta gamma/);
  assert.equal((await p.act('read_terminal', { program: 'p99' })).code, 'not_found');
  await p.done();
});

test('crashes, errors in a page, questions, and who is using the desktop', async () => {
  const p = await page();
  const { window: id, program } = await p.act('run', { command: 'node boom.js' });
  await p.waitForTimeout(100);
  await p.evaluate((one) => { os.programs.print(one, 'a\r\nb\r\nc\r\nd\r\ne\r\nf\r\n'); os.programs.end(one, 1); }, program);
  const notice = p.locator('.desktop-notice');
  await notice.waitFor();
  assert.match(await notice.innerText(), /^node boom\.js crashed \(code 1\)\.\s+b\s+c\s+d\s+e\s+f\s+Start again/);
  assert.match(await p.locator(`[data-window="${id}"] .desktop-title`).innerText(), /Crashed/);
  assert.match(await p.locator(`[data-window="${id}"] .desktop-ended`).innerText(), /Crashed \(code 1\)\s+Start again/);
  assert.equal(await p.getAttribute('.desktop-tile', 'data-state'), 'crashed');
  await p.locator(`[data-window="${id}"] .desktop-ended button`).click();
  await p.waitForTimeout(150);
  assert.equal(await notice.count(), 0);
  assert.equal((await p.wins()).length, 1);
  const next = (await p.win(id)).shows.program;
  assert.notEqual(next, program);
  await p.evaluate((one) => os.programs.stop(one), next); await p.waitForTimeout(150);
  assert.match(await p.locator(`[data-window="${id}"] .desktop-ended`).innerText(), /^Stopped/);
  assert.equal(await notice.count(), 0);
  assert.equal((await p.act('close', { finished: true })).closed, 1);

  const hello = await p.act('open', { app: 'hello' });
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', hello.window);
  await p.evaluate(() => { for (const fn of os.wrongs) { fn({ port: 4001, kind: 'error', message: 'x is not defined', where: 'app.js:3' }); fn({ port: 4001, kind: 'error', message: 'x is not defined', where: 'app.js:3' }); fn({ port: 4001, kind: 'logged', message: 'late' }); } });
  const mark = p.locator(`[data-window="${hello.window}"] .desktop-wrong`);
  assert.equal(await mark.innerText(), '3');
  await mark.click();
  assert.match(await p.locator('.desktop-errors').innerText(), /^late\s+x is not defined\s+app\.js:3\s+2×/);
  assert.deepEqual((await p.win(hello.window)).errors.map((one) => one.times), [1, 2]);
  await p.click(`[data-window="${hello.window}"] [title="Load the page again"]`);
  assert.equal(await mark.isVisible(), false);
  assert.equal(await notice.count(), 0);

  // A question shows in its window, takes no key, and is answered as the person.
  const term = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(100);
  await p.evaluate((one) => os.records.add('questions', { id: 'q1', app: 'terminal', text: 'Let Terminal use your GitHub account?', for: one, box: 'Always' }), term.program);
  await p.keyboard.press('Enter'); await p.keyboard.type(' y');
  assert.equal(await p.evaluate(() => os.answered), undefined);
  const asked = p.locator(`[data-window="${term.window}"] .desktop-question`);
  await asked.waitFor();
  assert.equal(await p.locator(`.desktop-tile[data-state="waiting"]`).count(), 1);
  assert.equal(await asked.locator('button[data-person="answer"]').count(), 2);
  await asked.locator('input').check();
  await asked.getByText('Allow').click(); await p.waitForTimeout(50);
  assert.deepEqual(await p.evaluate(() => os.answered), [['q1', true, true]]);
  await p.evaluate(() => os.records.add('questions', { app: 'npm:x', text: 'Install x from npm?' }));
  await p.locator('.desktop-questions .desktop-question').waitFor();

  await p.act('arrange', { window: hello.window, front: true }, { by: 'outside', name: 'Claude' });
  assert.match(await p.locator('.desktop-label').innerText(), /Claude is using your desktop/);
  assert.equal(await p.locator(`[data-window="${hello.window}"].desktop-used`).count(), 1);
  await p.evaluate(() => { os.desktop.label('Claude', () => { window.cut = true; }); });
  await p.waitForTimeout(5100);
  assert.match(await p.locator('.desktop-label').innerText(), /Claude is connected/);
  await p.click('.desktop-label button');
  assert.equal(await p.evaluate(() => window.cut), true);
  await p.evaluate(() => os.desktop.label());
  assert.equal(await p.locator('.desktop-label').isVisible(), false);
  // Activity
  await p.act('open', { screen: 'activity' });
  assert.match(await p.locator('.desktop-activity-list').innerText(), /Logged as an error in Hello: late[\s\S]*An error in Hello: x is not defined \(app\.js:3\)\s*2×/);
  await p.getByRole('button', { name: 'Installs' }).click();
  assert.match(await p.locator('.desktop-activity-list').innerText(), /Nothing of this kind/);
  await p.done();
});

test('the dock, the app list, the command list and the menus', async () => {
  const p = await page();
  const plus = await p.locator('.desktop-plus').boundingBox();
  await p.click('.desktop-plus');
  await p.keyboard.type('hel'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => os.records.all('windows').some((one) => one.side === 'page'));
  assert.deepEqual(await p.locator('.desktop-plus').boundingBox(), plus);
  await p.click('.desktop-plus'); await p.locator('.desktop-list').waitFor(); await p.click('.desktop-plus');
  assert.equal(await p.locator('.desktop-list').count(), 0);
  const entry = async (text) => { await p.keyboard.press('Control+k'); await p.keyboard.type(text); await p.waitForTimeout(80); return p.locator('.desktop-entry').allInnerTexts(); };
  assert.ok((await entry('4001')).some((one) => one.startsWith('localhost:4001')));
  await p.keyboard.press('Escape');
  assert.ok((await entry('server.js')).some((one) => one.includes('/home/me/shop/server.js')));
  await p.keyboard.press('Escape');
  await entry('se'); assert.match(await p.locator('.desktop-entry[aria-selected="true"]').innerText(), /^Settings/); await p.keyboard.press('Escape');
  await entry('> node x.js'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => os.records.all('programs').at(-1).line), 'node x.js');
  const id = (await p.wins()).at(-1).id, x = (await p.win(id)).x;
  await entry('move'); await p.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  assert.equal((await p.win(id)).x, x + 60);
  await entry('left half'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  assert.equal((await p.win(id)).width, 640); assert.equal((await p.win(id)).x, (await p.act('view', {})).x);
  await p.evaluate((one) => os.programs.end(os.records.get('windows', one).shows.program, 0), id);
  assert.match(await p.locator(`[data-window="${id}"] .desktop-ended`).innerText(), /^Finished/);
  await entry('close what'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  assert.equal(await p.win(id), undefined);
  // Menus
  await p.locator('.desktop-tile').first().click({ button: 'right' });
  const menu = await p.locator('.desktop-menu').innerText();
  assert.match(menu, /Hello\s+Stop\s+Start again\s+Close\s+Open another\s+Open with words…\s+Settings\s+Uninstall…/);
  await p.getByText('Uninstall…').click();
  await p.locator('.desktop-uninstall').waitFor();
  assert.match(await p.locator('.desktop-uninstall').innerText(), /Uninstall Hello\? It is running and will be stopped\.[\s\S]*Uninstall\s+Keep it/);
  await p.getByText('Keep it').click();
  await p.click('.desktop-plus');
  await p.locator('.desktop-entry', { hasText: 'Node-RED' }).click({ button: 'right' });
  await p.getByText('Update to 4.2.0').waitFor();
  const box = await p.locator('.desktop-menu').boundingBox();
  await p.getByText('Uninstall…').click();
  await p.locator('.desktop-uninstall').waitFor();
  const button = await p.locator('.desktop-uninstall button.danger').boundingBox();
  await p.getByText('The app takes 2 MB').waitFor();
  assert.deepEqual(await p.locator('.desktop-uninstall button.danger').boundingBox(), button);
  await p.locator('.desktop-uninstall button.danger').click();
  await p.getByText('Node-RED is uninstalled').waitFor();
  assert.ok(box);
  // An app that lacks a setting it needs opens on its page in the Store.
  const weather = await p.act('open', { app: 'weather' });
  assert.equal(weather.program, null);
  assert.deepEqual((await p.win(weather.window)).shows, { screen: 'store', about: 'weather' });
  await p.mouse.click(60, 600, { button: 'right' });
  assert.match(await p.locator('.desktop-menu').innerText(), /Show all\s+Tidy up\s+Terminal\s+Store\s+Settings/);
  await p.keyboard.press('Escape');
  await p.evaluate(() => os.files.set({ typed: ['/home/me/notes.txt'] }));
  assert.equal(await p.locator('.desktop-saved').innerText(), '1 file to save');
  await p.click('.desktop-saved'); await p.waitForTimeout(80);
  assert.deepEqual((await p.wins()).find((one) => one.shows.screen === 'files').shows.about, '/home/me/notes.txt');
  await p.evaluate(() => os.files.set({ typed: [], saved: 'not saved', why: 'The disk is full.' }));
  await p.click('.desktop-saved');
  assert.match(await p.locator('.desktop-saved-panel').innerText(), /Files says: Not saved\.\s+The disk is full\./);
  // The mark and the open panel say what Files says, and say it anew when Files does.
  await p.evaluate(() => os.files.set({ words: { mark: 'Kept nowhere', sentence: 'Do not close this tab yet.' } }));
  assert.equal(await p.locator('.desktop-saved').innerText(), 'Kept nowhere');
  assert.equal(await p.getAttribute('.desktop-saved', 'title'), 'Do not close this tab yet.');
  assert.match(await p.locator('.desktop-saved-panel').innerText(), /^Do not close this tab yet\./);
  await p.evaluate(() => os.files.set({ saved: 'saved', why: null }));
  assert.match(await p.locator('.desktop-saved-panel').innerText(), /^Files says: Saved\.\s+Take a copy$/);
  await p.evaluate(() => os.files.set({ saved: 'not saved', why: 'The disk is full.' }));
  await p.keyboard.press('Escape');
  // It stays in sight as a notice, by name, with its two buttons and no cross, until a save succeeds.
  await p.evaluate(() => { os.files.calls = []; os.files.tryAgain = async () => os.files.calls.push('again'); os.files.downloadUnsaved = () => os.files.calls.push('zip'); os.files.set({ unsaved: { files: ['/home/me/notes.txt'], more: 0 } }); });
  const standing = p.locator('.desktop-standing');
  assert.match(await standing.innerText(), /Files says: Not saved\.\s+Not saved: notes\.txt\./);
  assert.equal(await standing.locator('[title=Dismiss]').count(), 0);
  await standing.getByText('Try again').click(); await standing.getByText('Download what isn’t saved').click();
  assert.deepEqual(await p.evaluate(() => os.files.calls), ['again', 'zip']);
  await p.evaluate(() => os.files.set({ saved: 'saving' }));
  assert.equal(await standing.count(), 1);
  await p.evaluate(() => os.files.set({ saved: 'without packages', unsaved: null, waits: [{ folder: '/home/me/shop/node_modules', app: null, bytes: 2e6 }] }));
  assert.equal(await standing.count(), 0);
  assert.equal(await p.locator('.desktop-saved').innerText(), 'Saved without packages');
  await p.click('.desktop-saved');
  assert.match(await p.locator('.desktop-saved-panel').innerText(), /shop\/node_modules: 2\.0 MB/);
  await p.done();
});

test('coming back after a reload', async () => {
  const p = await page();
  const hello = await p.act('open', { app: 'hello' });
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', hello.window);
  const shell = await p.act('open', { app: 'terminal' });
  const term = await p.act('run', { command: 'node server.js' }); // only a line that served a page runs again
  await p.waitForTimeout(100);
  await p.evaluate((one) => os.programs.serve(one, 3000), term.program);
  await p.waitForFunction(() => os.records.all('windows').length === 4);
  await p.act('arrange', { window: (await p.wins()).find((one) => one.shows.port).id, x: 77, y: 88, width: 500, height: 400 });
  await p.act('arrange', { window: hello.window, side: 'terminal' });
  const crash = await p.act('run', { command: 'false' });
  await p.evaluate((one) => os.programs.end(one, 1), crash.program);
  await p.act('view', { x: 33, y: 44, zoom: 0.9 });
  await p.waitForTimeout(400);
  const before = await p.wins();
  await p.evaluate(() => sessionStorage.setItem('snapshot', JSON.stringify(os.records.snapshot())));
  await p.reload();
  await p.waitForFunction('window.os');
  assert.deepEqual(await p.act('view', {}), { ok: true, x: 33, y: 44, zoom: 0.9 });
  assert.equal(await p.locator('.desktop-notice').count(), 0);
  assert.equal(await p.locator('.desktop-tile[data-state="crashed"]').count(), 1);
  await p.waitForFunction(() => os.records.all('windows').length === 5);
  await p.waitForTimeout(1200);
  const now = await p.wins();
  const extra = now.find((one) => one.shows.port);
  const was = before.find((one) => one.shows.port); // the next window may have pushed it aside
  assert.deepEqual([extra.x, extra.y, extra.width, extra.height], [was.x, was.y, 500, 400]);
  for (const old of before.filter((one) => !one.shows.port)) { const one = now.find((other) => other.id === old.id); assert.deepEqual([one.x, one.y, one.width, one.height, one.size], [old.x, old.y, old.width, old.height, old.size]); }
  assert.equal(now.sort((a, b) => b.layer - a.layer)[0].id, crash.window, 'the same window is in front');
  assert.equal(now.find((one) => one.id === hello.window).side, 'terminal');
  // The shell is back, so a page that somebody serves in it now is news, and comes to the front.
  await p.evaluate((id) => os.programs.serve(os.records.get('windows', id).shows.program, 3500), shell.window);
  await p.waitForFunction(() => os.records.all('windows').some((one) => one.shows.port === 3500));
  assert.equal((await p.wins()).sort((a, b) => b.layer - a.layer)[0].shows.port, 3500);
  await p.done();
});

test('two fingers zoom the desktop, and the text of a terminal', async () => {
  const p = await page({ viewport: { width: 1100, height: 800 }, hasTouch: true });
  await p.evaluate(() => os.desktop.layout('desktop'));
  const client = await p.context().newCDPSession(p);
  const pinch = async (x, y, from, to) => {
    const points = (wide) => [{ x: x - wide, y, id: 1 }, { x: x + wide, y, id: 2 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
    for (let i = 1; i <= 8; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from + ((to - from) * i) / 8) });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(100);
  };
  await pinch(500, 300, 50, 100);
  const { zoom } = await p.act('view', {});
  assert.ok(zoom > 1.6 && zoom < 2.2, String(zoom));
  await p.act('view', { x: 0, y: 0, zoom: 1 });
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(200);
  const { cols } = await p.evaluate((one) => os.programs.sizes.get(one), program);
  const box = await p.rect(id);
  await pinch(box.x + 300, box.y + 200, 50, 90);
  assert.ok((await p.evaluate((one) => os.programs.sizes.get(one), program)).cols < cols);
  assert.equal((await p.act('view', {})).zoom, 1);
  await p.done();
});

test('beside the Assistant, and the look', async () => {
  const p = await page();
  const { window: assistant } = await p.act('open', { screen: 'assistant' });
  const side = await p.win(assistant);
  const space = await p.evaluate(() => os.desktop.space());
  assert.equal(space.width, side.x);
  for (const screen of ['files', 'store', 'settings']) {
    const { window: id } = await p.act('open', { screen });
    const one = await p.win(id);
    assert.ok(one.x + one.width <= side.x, screen);
  }
  const { window: id } = await p.act('open', { app: 'terminal' });
  await p.act('change', {});
  await p.evaluate(() => os.desktop.look('dark')); await p.waitForTimeout(100);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.desktop')).backgroundColor), 'rgb(15, 17, 23)');
  assert.equal(await p.evaluate(() => localStorage.getItem('harbour-os-3-look')), 'dark');
  assert.ok(id);
  await p.done();
});

test('waiting for a program and for its page is said', async () => {
  const p = await page();
  const shown = await p.evaluate(() => {
    const quiet = (app, line) => { const { id } = os.records.add('programs', { app, state: 'running', asked: false, since: Date.now(), pages: [], line }); return { program: id, window: os.desktop.open({ program: id }) }; };
    return [quiet('terminal', 'npx quiet'), quiet('hello')];
  });
  const starting = p.locator(`[data-window="${shown[0].window}"] .desktop-starting`);
  await p.waitForTimeout(500); assert.equal(await starting.isVisible(), false);
  await p.waitForTimeout(900); assert.equal(await starting.innerText(), 'Starting npx quiet');
  await p.evaluate((id) => os.programs.print(id, 'x'), shown[0].program); await p.waitForTimeout(50);
  assert.equal(await starting.isVisible(), false);
  await p.waitForTimeout(10000);
  assert.match(await p.locator(`[data-window="${shown[1].window}"] .desktop-strip:visible`).innerText(), /^No page yet, after 1\d seconds\.$/);
  assert.equal(await p.locator(`[data-window="${shown[0].window}"] .desktop-strip:visible`).count(), 0);
  await p.evaluate((id) => os.programs.serve(id, 4001), shown[1].program);
  await p.waitForFunction((id) => os.records.get('windows', id).side === 'page', shown[1].window);
  assert.equal(await p.locator('.desktop-strip:visible').count(), 0);
  await p.done();
});

test('an empty window says what it waits for, and can be started again', async () => {
  const p = await page();
  // As if they had been started 28 seconds ago.
  const quiet = (line) => p.evaluate(async (what) => { const { now } = Date; Date.now = () => now() - 28000; const { id } = os.records.add('programs', { app: 'terminal', state: 'running', asked: false, since: Date.now(), pages: [], line: what }); const window = os.desktop.open({ program: id }); await new Promise((done) => setTimeout(done, 50)); Date.now = now; return { program: id, window }; }, line);
  const one = await quiet('claude');
  const at = (what) => p.locator(`[data-window="${what.window}"] .desktop-starting`);
  await p.waitForTimeout(300);
  // Codes for the screen are no letters, and an answer of the terminal is nobody's typing.
  await p.evaluate((id) => os.programs.print(id, '\x1b[?25l\x1b[2J\x1b[H\x1b[c\x1b[6n\r\n'), one.program);
  await p.waitForTimeout(900);
  assert.equal(await at(one).innerText(), 'Starting claude');
  await p.waitForTimeout(2600);
  assert.match(await at(one).innerText(), /^claude hasn’t shown anything for 3\d seconds\. On a phone, starting can take a minute or more\.\s+Start it again$/);
  const before = await at(one).innerText(); await p.waitForTimeout(1300); assert.notEqual(await at(one).innerText(), before, 'it counts');
  await at(one).getByRole('button', { name: 'Start it again' }).click(); await p.waitForTimeout(200);
  assert.notEqual(await p.evaluate((id) => os.records.get('windows', id).shows.program, one.window), one.program);
  // Whoever types into it knows what it is for.
  const two = await quiet('cat'); await p.waitForTimeout(2600);
  assert.ok(await at(two).isVisible());
  await p.locator(`[data-window="${two.window}"] .xterm-screen`).click({ position: { x: 200, y: 200 } }); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(100);
  assert.equal(await at(two).isVisible(), false);
  await p.done();
});

test('the first page ends "Starting", also in a window of its own', async () => {
  const p = await page();
  const { program, window: id } = await p.evaluate(() => { const one = os.records.add('programs', { app: 'terminal', state: 'running', asked: false, since: Date.now(), pages: [], line: 'node mute.cjs' }).id; return { program: one, window: os.desktop.open({ program: one }) }; });
  const starting = p.locator(`[data-window="${id}"] .desktop-starting`);
  await starting.waitFor();
  await p.evaluate((one) => os.programs.serve(one, 3000), program);
  await p.waitForFunction(() => os.records.all('windows').find((one) => one.shows.port)?.loaded);
  assert.equal(await starting.isVisible(), false);
  await p.done();
});

test('many crashes at once are one notice, and the clear message takes its place', async () => {
  const p = await page();
  for (let i = 0; i < 3; i++) await p.act('run', { command: `node ${i}.js` });
  await p.waitForTimeout(60);
  await p.evaluate(() => { for (const one of os.records.all('programs')) os.programs.end(one.id, 1); });
  await p.waitForTimeout(200);
  assert.deepEqual(await p.locator('.desktop-notice p').allInnerTexts(), ['3 programs crashed: node 0.js, node 1.js, node 2.js.']);
  await p.evaluate(() => os.desktop.notice({ text: 'It ran out of memory.', bad: true, button: 'Restart the runtime', press() {} }));
  assert.deepEqual(await p.locator('.desktop-notice p').allInnerTexts(), ['It ran out of memory.']);
  await p.done();
});

test('a notice about several crashes goes when all of them have been closed', async () => {
  for (const options of [{}, phone]) {
    const p = await page(options);
    const [a, b] = [await p.act('run', { command: 'exit 4' }), await p.act('run', { command: 'exit 5' })];
    await p.waitForTimeout(60);
    await p.evaluate((ids) => ids.forEach((id, i) => os.programs.end(id, 4 + i)), [a.program, b.program]);
    await p.waitForTimeout(150);
    const notices = p.locator('.desktop-notice');
    assert.match(await notices.innerText(), /^2 programs crashed: exit 4, exit 5\./);
    await p.act('close', { window: a.window });
    assert.equal(await notices.count(), 1);
    await p.act('close', { window: b.window });
    assert.equal(await notices.count(), 0);
    await p.done();
  }
});

test('with a phone’s keyboard up, notices stand under the title bar and cover no line', async () => {
  const p = await page(phone);
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(150);
  await p.evaluate(() => os.desktop.notice({ text: 'Something went wrong here', bad: true, button: 'Start again' }));
  await p.evaluate((one) => os.records.add('questions', { app: 'npm:x', text: 'Install x?' }), program);
  const box = (what) => p.locator(what).boundingBox();
  assert.ok((await box('.desktop-notice')).y > 390);
  await p.setViewportSize({ width: 390, height: 500 });
  await p.waitForTimeout(250);
  const notice = await box('.desktop-notice'), rows = await box('.xterm-screen'), question = await box('.desktop-question');
  assert.ok(notice.y >= 44 && notice.y <= 56, JSON.stringify(notice));
  assert.ok(rows.y >= notice.y + notice.height, JSON.stringify([notice, rows]));
  assert.ok(question.y + question.height <= 492 && question.y + question.height > 470, JSON.stringify(question)); // the bar gives way
  await p.locator('.desktop-notice [title="Dismiss"]').tap(); await p.waitForTimeout(150);
  near((await box(`[data-window="${id}"] .desktop-body`)).y, 44);
  await p.evaluate(() => os.desktop.notice({ text: 'Again', bad: true }));
  await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(250);
  assert.ok((await box('.desktop-notice')).y > 390);
  near((await box(`[data-window="${id}"] .desktop-body`)).y, 44);
  await p.done();
});

test('a tile leads to the program’s next window, also in a large one', async () => {
  const p = await page();
  const { window: id } = await p.act('open', { app: 'hello' });
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', id);
  await p.waitForTimeout(400);
  const side = async () => (await p.win(id)).side;
  await p.click('.desktop-tile'); await p.waitForTimeout(100);
  assert.equal(await side(), 'terminal');
  await p.keyboard.press('Control+c');
  assert.equal(await p.evaluate(() => os.programs.typed.at(-1)?.[1]), '\x03');
  await p.click('.desktop-tile'); await p.waitForTimeout(100);
  assert.equal(await side(), 'page');
  // Behind another, or out of sight, it only comes back.
  const files = (await p.act('open', { screen: 'files' })).window;
  await p.click('.desktop-tile >> nth=0'); await p.waitForTimeout(100);
  assert.equal(await side(), 'page');
  await p.act('view', { x: 5000, y: 5000 }); await p.waitForTimeout(300);
  await p.click('.desktop-tile >> nth=0'); await p.waitForTimeout(350);
  assert.equal(await side(), 'page');
  assert.ok((await p.rect(id)).x > 0);
  await p.click('.desktop-tile >> nth=1'); await p.click('.desktop-tile >> nth=1'); await p.waitForTimeout(100);
  assert.equal((await p.win(files)).size, 'normal');
  // A terminal and the page that it serves
  const term = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(100);
  await p.evaluate((one) => os.programs.serve(one, 3000), term.program);
  await p.waitForFunction(() => os.records.all('windows').find((one) => one.shows.port)?.loaded);
  await p.waitForTimeout(300);
  const front = () => p.evaluate(() => document.querySelector('.desktop-window.front').dataset.window);
  const first = await front();
  await p.click('.desktop-tile >> nth=2'); await p.waitForTimeout(100);
  assert.notEqual(first, term.window); assert.equal(await front(), term.window);
  await p.click('.desktop-tile >> nth=2'); await p.waitForTimeout(100);
  assert.equal(await front(), first);
  await p.done();
});

test('in Show all a cross closes its window, and the rest of it leads there', async () => {
  for (const [options, by, count] of [[{}, 9, 4]]) { // a phone has Open instead: views.browser.js
    const p = await page(options);
    for (let i = 0; i < count; i++) await p.act('open', { app: 'sheep', new: true });
    await p.waitForTimeout(200);
    const press = (x, y) => (options.hasTouch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
    const cross = async (id) => { const box = await p.locator(`[data-window="${id}"] [title="Close"]`).boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
    await p.click('[title="Show all"]'); await p.waitForTimeout(350);
    for (const [dx, dy] of [[0, 0], [by, by], [-by, -by]]) {
      const ids = (await p.wins()).map((one) => one.id), id = ids[1];
      const [x, y] = await cross(id);
      await press(x + dx, y + dy); await p.waitForTimeout(350);
      assert.deepEqual((await p.wins()).map((one) => one.id), ids.filter((one) => one !== id));
      assert.equal(await p.getAttribute('[title="Show all"]', 'aria-pressed'), 'true');
    }
    const last = (await p.wins())[0].id, box = await p.rect(last);
    await press(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(400);
    assert.equal(await p.getAttribute('[title="Show all"]', 'aria-pressed'), 'false');
    assert.equal(await p.evaluate(() => document.querySelector('.desktop-window.front').dataset.window), last);
    // The last one closed, there is nothing left to show.
    for (const one of (await p.wins()).slice(1)) await p.act('close', { window: one.id });
    await p.click('[title="Show all"]'); await p.waitForTimeout(350);
    await press(...await cross(last)); await p.waitForTimeout(350);
    assert.equal((await p.wins()).length, 0);
    assert.equal(await p.getAttribute('[title="Show all"]', 'aria-pressed'), 'false');
    await p.done();
  }
});

test('beside the Assistant there is room for two on a wide screen, and the workspace has its name', async () => {
  const p = await page({ viewport: { width: 1680, height: 900 } });
  const { window: assistant } = await p.act('open', { screen: 'assistant' });
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(100);
  await p.evaluate((one) => os.programs.serve(one, 3000), program);
  await p.waitForFunction(() => os.records.all('windows').length === 3);
  await p.waitForTimeout(300);
  const [a, b, c] = [await p.rect(id), await p.rect((await p.wins()).at(-1).id), await p.rect(assistant)];
  assert.ok(a.x >= 0 && a.x + a.width <= b.x && b.x + b.width <= c.x && c.x + c.width <= 1680, JSON.stringify([a, b, c]));
  assert.equal(await p.locator('.desktop-place').isVisible(), false);
  await p.evaluate(() => { os.files.workspaces.spaces.push({ id: 'two', name: 'Garden' }); os.files.set({}); });
  await p.waitForTimeout(50);
  assert.equal(await p.locator('.desktop-place').innerText(), 'My workspace');
  assert.match(await p.title(), / · My workspace · Harbour OS$/);
  await p.click('.desktop-place'); await p.waitForTimeout(50);
  assert.deepEqual((await p.wins()).at(-1).shows, { screen: 'settings', about: 'workspaces' });
  await p.done();
});

test('fingers: scrolling a terminal, wide edges, 44px, and a page without our script', async () => {
  const p = await page({ hasTouch: true });
  await p.evaluate(() => os.desktop.layout('desktop'));
  const client = await p.context().newCDPSession(p);
  const swipe = async (from, to) => {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] });
    for (let i = 1; i <= 10; i++) { await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / 10, y: from[1] + ((to[1] - from[1]) * i) / 10 }] }); await p.waitForTimeout(16); }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(150);
  };
  const { window: id, program } = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(250);
  await p.evaluate((one) => os.programs.print(one, Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\r\n')), program);
  await p.waitForTimeout(200);
  const top = () => p.evaluate(() => document.querySelector('.xterm-viewport').scrollTop);
  const before = await top();
  let box = await p.rect(id);
  await swipe([box.x + 300, box.y + 150], [box.x + 300, box.y + 400]);
  assert.ok(await top() < before - 150, `${before} ${await top()}`);
  assert.deepEqual(await p.rect(id), box);
  await p.evaluate((one) => { os.programs.print(one, '\x1b[?1049h\x1b[Hfull screen'); os.programs.typed.splice(0); }, program);
  await p.waitForTimeout(100);
  await swipe([box.x + 300, box.y + 400], [box.x + 300, box.y + 250]);
  assert.match(await p.evaluate(() => os.programs.typed.map((one) => one[1]).join('')), /^(\x1b[[O]B){4,12}$/);
  await p.evaluate((one) => os.programs.print(one, '\x1b[?1049l'), program);
  await swipe([box.x + box.width + 6, box.y + 200], [box.x + box.width + 66, box.y + 200]);
  assert.ok(Math.abs((await p.win(id)).width - 700) <= 2, String((await p.win(id)).width));
  await swipe([box.x + 100, box.y + 16], [box.x + 50, box.y + 36]);
  assert.ok(Math.abs((await p.rect(id)).x - box.x + 50) <= 2);
  const plain = await p.act('open', { screen: 'files' });
  await p.evaluate((one) => os.records.change('programs', one, { pages: [{ port: 7000, address: `${PAGES}/7000/plain` }] }), program);
  await p.waitForFunction(() => os.records.all('windows').find((one) => one.shows.port)?.loaded, null, { timeout: 6000 });
  const extra = (await p.wins()).find((one) => one.shows.port).id;
  await p.act('arrange', { window: extra, x: 0, y: 0 });
  await p.act('arrange', { window: plain.window, x: 700, y: 200 }); await p.act('arrange', { window: plain.window, front: true });
  await p.act('view', { x: 0, y: 0 }); await p.waitForTimeout(350);
  await p.mouse.click(100, 200); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(() => document.querySelector('.desktop-window.front').dataset.window), extra);
  await p.done();
});

});
