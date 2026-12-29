// The script in a page that a real program serves in the runtime, and keys in a real terminal.
// `node --test controls/test/real.browser.js`, after `npm run build`.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { serveOver } from '../../runtime/test/real-server.js';

const { chromium } = createRequire(import.meta.url)('playwright');

const SERVER = `const http = require('http'); const fs = require('fs');
http.createServer((q, s) => { if (q.url === '/words') { s.setHeader('Content-Type', 'text/plain'); return s.end('Just words'); }
s.setHeader('Content-Type', 'text/html'); s.end(fs.readFileSync('page.html')); }).listen(4001);`;
const PAGE = '<!doctype html><title>Counter</title><h1>Counter</h1><p>0</p><button onclick="document.querySelector(\'p\').textContent++">One more</button><a href="/words">Words</a>';

test('Controls with a real program', { timeout: 100000 }, async () => {
  const site = await serveOver((pathname, request, { send }) => {
    if (!pathname.startsWith('/controls/')) return false;
    send(readFileSync(new URL(`..${pathname.slice(9)}`, import.meta.url)), pathname.endsWith('.html') ? 'text/html' : pathname.endsWith('.css') ? 'text/css' : 'text/javascript');
    return true;
  });
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1200, height: 800 } })).newPage();
    page.on('pageerror', (error) => console.log('page error:', error.message));
    await page.goto(`${site.url}controls/test/real.html`);
    await page.waitForFunction(() => window.os?.ready, null, { timeout: 60000 });
    const act = (name, input) => page.evaluate(([n, i]) => harbour.do(n, i), [name, input]);

    const { program, window } = await page.evaluate((files) => os.run('node', ['server.js'], files), { 'server.js': SERVER, 'page.html': PAGE });
    const there = await act('wait', { program, for: 'page', seconds: 40 });
    assert.equal(there.happened, true, JSON.stringify(there));
    const seen = await act('look', { window });
    assert.match(seen.text, /# Counter\n0\nOne more/);
    const more = seen.things.find((one) => one.name === 'One more');
    assert.match((await act('use', { handle: more.handle })).text, /# Counter\n1\n/);
    await page.evaluate(() => os.write('page.html', '<!doctype html><title>New</title><h1>Changed</h1><a href="/words">Words</a>'));
    assert.deepEqual(await act('reload', { window }), { ok: true });
    const after = await act('look', { window });
    assert.match(after.text, /# Changed/);
    assert.equal((await act('use', { handle: more.handle })).code, 'not_found');
    // A link leads to plain text, which has no script in it.
    assert.match((await act('use', { handle: after.things.find((one) => one.name === 'Words').handle })).text, /isn't HTML/);

    // Keys that follow each other quickly come in one piece, as in every terminal.
    const KEYS = 'process.stdin.setRawMode(true); process.stdin.on("data", (d) => { console.log(JSON.stringify(String(d))); if (String(d).includes("q")) process.exit(3); }); console.log("begin");';
    await page.evaluate((text) => os.run('node', ['keys.js'], { 'keys.js': text }), KEYS);
    const second = await page.evaluate(() => os.records.all('programs').at(-1).id);
    const main = await page.evaluate((id) => os.desktop.windowOf(id), second);
    assert.equal((await act('wait', { program: second, for: 'text', text: 'begin' })).happened, true);
    for (const key of ['ArrowUp', 'Ctrl+C', 'q']) await act('press', { window: main, key });
    const ended = await act('wait', { program: second, for: 'ended', seconds: 10 });
    assert.deepEqual([ended.happened, ended.program.exit], [true, 3]);
    const printed = await page.evaluate((id) => os.programs.text(id), second);
    assert.match(printed, /\[A/);
    assert.match(printed, /u0003/);
  } finally { await browser.close(); site.close(); }
});
