// The page in a browser, between stand-ins: from the whole tab into its window, early, late and not at all.
import assert from 'node:assert/strict';
import test from 'node:test';
import { serve } from './serve.js';

const { chromium } = await import('playwright');

test('Stack in a browser', async (t) => {
  const server = await serve(0);
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); server.close(); });
  const open = async (where) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route(/fonts\.(googleapis|gstatic)/, (route) => route.abort());
    const page = await context.newPage();
    await page.goto(base + where);
    return page;
  };
  const windowed = (page) => page.waitForSelector('.win[data-screen="stack"] #stack-page.stack-windowed', { timeout: 8000 });

  await t.test('scrolled, then opened: the same element, at the same place', async () => {
    const page = await open('/stack?slow=200');
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      window.sent = document.getElementById('stack-page');
      document.querySelector('.stack-scroll').scrollTop = 1400;
    });
    await page.evaluate(() => document.querySelector('.stack-shrink').click());
    await windowed(page);
    assert.ok(await page.evaluate(() => window.sent === document.getElementById('stack-page')));
    assert.ok(await page.evaluate(() => document.querySelector('.stack-scroll').scrollTop > 800));
    assert.equal(await page.locator('.stack-open').first().isVisible(), false);
    assert.equal(await page.locator('.win').count(), 1, 'Welcome isn’t beside it');
    await page.context().close();
  });

  await t.test('pressed before the desktop is ready', async () => {
    const page = await open('/stack?slow=2500');
    await page.locator('.stack-open').first().click();
    await page.waitForSelector('#stack-page.stack-moving');
    assert.equal(await page.locator('.starting-line').textContent(), 'Getting ready');
    await windowed(page);
    await page.context().close();
  });

  for (const why of ['blocked=1&slow=200', 'cannot=1']) {
    await t.test(`${why}: the page stays, and the button leads to /`, async () => {
      const page = await open(`/stack?${why}`);
      await page.waitForTimeout(800);
      await page.locator('.stack-open').first().click();
      await page.waitForURL((url) => url.pathname === '/');
      await page.context().close();
    });
  }
});
