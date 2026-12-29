// Larger and smaller, "As on a computer", and the line about a request that a site refused.
// Pages: desktop/windows.md, desktop/terminal.md, desktop/telling.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
const tablet = { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true };
const desktop = { viewport: { width: 1280, height: 800 } };
let server, browser;
test.before(async () => { server = await serve(); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); server.stop(); });

async function page(options) {
  const context = await browser.newContext(options);
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (error) => errors.push(error.stack));
  await p.goto(server.address);
  await p.waitForFunction('window.os');
  p.act = async (name, input) => { const answer = await p.evaluate(([a, b]) => window.act(a, b), [name, input]); await p.waitForTimeout(80); return answer; };
  p.hello = async () => {
    const answer = await p.act('open', { app: 'hello' });
    await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', answer.window);
    await p.waitForTimeout(450);
    return answer;
  };
  /** How wide the page inside believes it is, and how wide its frame is seen. */
  p.widths = async (id) => {
    await p.waitForTimeout(120);
    const frame = await p.evaluate((one) => ({ seen: Math.round(os.desktop.frame(one).getBoundingClientRect().width), src: os.desktop.frame(one).src }), id);
    const inner = p.frames().find((one) => one.url() === frame.src);
    return [await inner.evaluate(() => innerWidth), frame.seen];
  };
  p.size = (id) => p.evaluate((one) => os.desktop.element(one).querySelector('.xterm-rows').style.fontSize || getComputedStyle(os.desktop.element(one).querySelector('.xterm-rows')).fontSize, id);
  p.done = async () => { assert.deepEqual(errors, []); await context.close(); };
  return p;
}
const menu = (p, text) => p.locator('.desktop-menu').getByRole('menuitem', { name: text, exact: true });
const dots = (p) => p.locator('.desktop-window:visible [title="What can be done with this window"]').first().tap();

test('a phone: the three dots make a page larger and smaller, or lay it out as on a computer, and it is remembered', async () => {
  const p = await page(phone);
  const { window: id } = await p.hello();
  assert.deepEqual(await p.widths(id), [390, 390]);
  await p.evaluate((one) => { window.loaded = 0; os.desktop.frame(one).addEventListener('load', () => { window.loaded++; }); }, id);
  await dots(p);
  await p.waitForTimeout(250);
  for (const one of await p.locator('.desktop-menu button').all()) assert.ok((await one.boundingBox()).height >= 44);
  await menu(p, 'Larger').tap();
  assert.deepEqual(await p.widths(id), [355, 390]); // 390 at 110%, and still as wide as the window
  await menu(p, 'Larger').tap(); // the menu has stayed
  assert.deepEqual(await p.widths(id), [312, 390]);
  await menu(p, '125%, back to where it started').tap();
  assert.deepEqual(await p.widths(id), [390, 390]);
  await menu(p, 'Smaller').tap(); await menu(p, 'Smaller').tap(); await menu(p, 'Smaller').tap(); await menu(p, 'Smaller').tap();
  assert.deepEqual(await p.widths(id), [780, 390]);
  assert.equal(await menu(p, 'Smaller').isDisabled(), true);
  await p.locator('.desktop-menu').getByText('As on a computer').tap();
  assert.deepEqual(await p.widths(id), [1280, 390]);
  assert.equal(await menu(p, 'Smaller').isDisabled(), true);
  // Closer, it is laid out as before, only drawn larger, and a finger moves the window over it.
  await menu(p, 'Larger').tap();
  assert.deepEqual(await p.widths(id), [1280, 512]);
  const paper = () => p.evaluate((one) => { const e = os.desktop.frame(one).parentElement; e.scrollLeft = 1e4; return [e.scrollLeft, e.scrollWidth - e.clientWidth]; }, id);
  const [moved, room] = await paper();
  assert.ok(room >= 120 && moved >= room - 1, `${moved} ${room}`);
  await menu(p, '40%, back to where it started').tap();
  assert.deepEqual(await p.widths(id), [1280, 390]);
  await menu(p, 'Larger').tap();
  assert.equal(await p.locator('.desktop-menu [role="menuitemcheckbox"]').getAttribute('aria-checked'), 'true');
  await p.locator('.desktop-menu').getByText('As on a computer').tap();
  assert.deepEqual(await p.widths(id), [780, 390]);
  assert.equal(await p.evaluate(() => window.loaded), 0, 'no page is loaded again');
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('harbour-os-3-desktop')).sizes), { hello: { zoom: 50 } });
  assert.equal(await p.evaluate(() => visualViewport.scale), 1);
  // After a reload, and in another window of the app.
  await p.reload(); await p.waitForFunction('window.os'); await p.waitForTimeout(200);
  const again = await p.hello();
  assert.deepEqual(await p.widths(again.window), [780, 390]);
  // In the view called Desktop it keeps the size, and "as on a computer" is not for there.
  await p.evaluate(() => os.desktop.layout('desktop'));
  const [inner, seen] = await p.widths(again.window);
  assert.ok(Math.abs(inner - seen * 2) <= 2, `${inner} ${seen}`);
  await p.done();
});

test('a terminal: it starts at 10 on a phone and 12 on a tablet, and each app keeps its own size', async () => {
  for (const [options, size] of [[phone, '10px'], [tablet, '12px'], [desktop, '14px']]) {
    const p = await page(options);
    const { window: id } = await p.act('open', { app: 'terminal' });
    await p.waitForTimeout(300);
    assert.equal(await p.size(id), size);
    if (options === phone) {
      const cols = await p.evaluate(() => [...os.programs.sizes.values()][0].cols);
      assert.ok(cols >= 58 && cols <= 66, `${cols} columns`);
    }
    await p.done();
  }
  const p = await page(phone);
  const { window: id } = await p.act('open', { app: 'terminal' });
  await dots(p);
  await menu(p, 'Larger').tap(); await menu(p, 'Larger').tap();
  assert.equal(await p.size(id), '12px');
  assert.equal(await p.locator('.desktop-menu').getByText('As on a computer').count(), 0);
  const second = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(300);
  assert.equal(await p.size(second.window), '12px');
  await p.evaluate(() => os.desktop.layout('tablet'));
  await p.waitForTimeout(200);
  assert.equal(await p.size(second.window), '12px'); // chosen, so it stays
  await dots(p);
  await menu(p, '12px, back to where it started').tap();
  await p.evaluate(() => os.desktop.layout('phone'));
  await p.waitForTimeout(200);
  assert.equal(await p.size(second.window), '10px');
  // A screen has nothing to size.
  await p.act('open', { screen: 'files' });
  await dots(p);
  assert.equal(await menu(p, 'Larger').count(), 0);
  await p.done();
});

test('the view called Desktop: the right button on a title bar, and the command list', async () => {
  const p = await page(desktop);
  const { window: id } = await p.hello();
  const [start] = await p.widths(id);
  await p.click(`[data-window="${id}"] .desktop-title-text`, { button: 'right' });
  assert.deepEqual(await p.locator('.desktop-menu button').allInnerTexts(), ['Smaller', '100%', 'Larger']);
  await menu(p, 'Larger').click();
  assert.ok(Math.abs((await p.widths(id))[0] - start / 1.1) <= 2);
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k');
  await p.locator('.desktop-search input').fill('larger');
  await p.locator('.desktop-entry', { hasText: 'Larger' }).click();
  assert.ok(Math.abs((await p.widths(id))[0] - start / 1.25) <= 2);
  await p.keyboard.press('Control+k');
  await p.locator('.desktop-search input').fill('125');
  await p.locator('.desktop-entry', { hasText: '125%' }).click();
  assert.equal((await p.widths(id))[0], start);
  await p.keyboard.press('Control+k');
  assert.equal(await p.locator('.desktop-entry', { hasText: 'As on a computer' }).count(), 0);
  await p.keyboard.press('Escape');
  // The wheel over a terminal is kept for its app too.
  const term = await p.act('open', { app: 'terminal' });
  await p.waitForTimeout(300);
  await p.locator(`[data-window="${term.window}"] .desktop-terminal`).hover();
  await p.keyboard.down('Control'); await p.mouse.wheel(0, -120); await p.keyboard.up('Control');
  await p.waitForTimeout(200);
  const size = await p.size(term.window);
  assert.notEqual(size, '14px');
  assert.equal(`${await p.evaluate(() => JSON.parse(localStorage.getItem('harbour-os-3-desktop')).text)}px`, size);
  await p.done();
});

test('Activity: a refused request is a line with a button, and only the person presses it', async () => {
  for (const options of [desktop, phone]) {
    const p = await page(options);
    await p.evaluate(() => {
      let state = { choice: 'only', only: [], except: [], server: ['api.example.com'], owner: false };
      const fns = new Set();
      os.permissions.sites = { state: () => state, set: async (change) => { state = { ...state, ...change }; for (const fn of fns) fn(); }, on: (fn) => { fns.add(fn); return () => fns.delete(fn); } };
      window.sites = () => state;
      const line = (site, text) => os.records.log({ type: 'site', site, text });
      line('api.example.com', 'Kimi Code couldn’t reach `api.example.com`. That site refuses web pages.');
      line('other.example', 'Kimi Code couldn’t reach `other.example`. That site refuses web pages.');
      line('nowhere.example', 'Kimi Code couldn’t reach `nowhere.example`. That site isn’t there.');
      os.records.log({ type: 'program', text: 'Started Hello' });
    });
    await p.act('open', { screen: 'activity' });
    await p.getByRole('button', { name: 'Refused requests' }).click();
    const rows = p.locator('.desktop-activity-list li[data-type]');
    assert.equal(await rows.count(), 3);
    const row = (site) => rows.filter({ hasText: site });
    assert.equal(await row('nowhere.example').locator('button').count(), 0);
    assert.equal(await row('other.example').locator('button').innerText(), 'Look at the sites');
    const allow = row('api.example.com').locator('button');
    assert.equal(await allow.innerText(), 'Allow it through our server');
    assert.equal(await allow.getAttribute('data-person'), '');
    const box = await allow.boundingBox(), list = await p.locator('.desktop-activity').boundingBox();
    assert.ok(box.x >= list.x && box.x + box.width <= list.x + list.width, 'within the screen');
    await allow.click();
    assert.deepEqual(await p.evaluate(() => sites().only), [{ host: 'api.example.com', apps: [] }]);
    assert.equal(await allow.count(), 0);
    await row('other.example').locator('button').click();
    await p.waitForFunction(() => os.records.all('windows').some((one) => one.shows.screen === 'settings' && one.shows.about === 'sites'));
    await p.done();
  }
});

test('a finger has 44px around the buttons of a window, also with a title bar of 32px', async () => {
  const p = await page({ ...desktop, hasTouch: true, isMobile: true });
  await p.evaluate(() => os.desktop.layout('desktop'));
  const { window: id } = await p.hello();
  for (const name of ['Minimise', 'Maximise']) {
    const hit = await p.locator(`[data-window="${id}"] [title="${name}"]`).evaluate((button) => { const b = button.getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2 + 21)?.closest('button') === button; });
    assert.equal(hit, true, name);
  }
  await p.done();
});

test('nothing in the row of sizes is cut off, and on a phone a button stands under its sentence', async () => {
  for (const options of [desktop, phone]) {
    const p = await page(options);
    const { window: id } = await p.hello();
    if (options === phone) await dots(p); else await p.click(`[data-window="${id}"] .desktop-title-text`, { button: 'right' });
    await p.waitForTimeout(250);
    for (const one of await p.locator('.desktop-menu-row button').all()) assert.ok(await one.evaluate((button) => button.scrollWidth <= button.clientWidth), await one.innerText());
    if (options === phone) {
      await p.keyboard.press('Escape');
      await p.evaluate(() => { os.permissions.sites = { state: () => ({ choice: 'only', only: [], except: [], server: ['a.example'], owner: false }) }; os.records.log({ type: 'site', site: 'a.example', text: 'Kimi Code couldn’t reach `a.example`. That site refuses web pages.' }); });
      await p.act('open', { screen: 'activity' });
      const line = await p.locator('li[data-type="site"] > span').boundingBox(), button = await p.locator('li[data-type="site"] button').boundingBox();
      assert.ok(button.y >= line.y + line.height && line.width > 250, JSON.stringify([line, button]));
    }
    await p.done();
  }
});
