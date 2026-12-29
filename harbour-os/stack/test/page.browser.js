// The page before there is any desktop, in a real browser: its buttons, its movement and its ship.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';

const read = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', name), 'utf8');
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}${read('page.css')}</style><body>${read('page.html')}<script>${read('page.js')}</script>`;

test('before the desktop', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const fresh = async (options) => {
    const page = await (await browser.newContext(options)).newPage();
    await page.setContent(html);
    return page;
  };
  const cls = (page) => page.getAttribute('#stack-page', 'class');
  const width = (page) => page.evaluate(() => Math.round(document.getElementById('stack-page').getBoundingClientRect().width));

  await t.test('Look around makes it a window, and again minimises it', async () => {
    const page = await fresh({ viewport: { width: 1000, height: 800 } });
    const look = page.locator('.stack-hero .stack-open');
    await look.click();
    await page.waitForTimeout(700);
    assert.equal(await width(page), 840);
    await look.click();
    assert.match(await cls(page), /stack-away/);
  });

  await t.test('Close closes it', async () => {
    const page = await fresh();
    await page.getByRole('button', { name: 'Close Stack' }).click();
    await page.waitForTimeout(700);
    assert.match(await cls(page), /stack-gone/);
  });

  await t.test('a phone has no middle button, and nothing is wider than it', async () => {
    const page = await fresh({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
    assert.equal(await page.locator('.stack-size').isVisible(), false);
    assert.equal(await page.evaluate(() => document.querySelector('.stack-scroll').scrollWidth), 320);
  });

  await t.test('the ship sails, and lies still where less movement is wanted', async () => {
    for (const [reducedMotion, moves] of [['no-preference', true], ['reduce', false]]) {
      const page = await fresh({ reducedMotion });
      const ship = () => page.getAttribute('.stack-ship', 'transform');
      await page.waitForTimeout(300);
      const first = await ship();
      await page.waitForTimeout(300);
      assert.equal(first !== await ship(), moves);
    }
  });
});
