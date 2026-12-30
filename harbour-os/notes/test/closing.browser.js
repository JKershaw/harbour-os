// node test/closing.browser.js — needs Playwright. A page is closed while a long note is on its way up a slow line.
'use strict';
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const port = 7700 + Math.floor(Math.random() * 200);
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: data } });
  await new Promise((r) => server.stdout.once('data', r));
  let slow = 0; // ms for each 4 KiB on the way up
  const open = new Set();
  const line = net.createServer((from) => {
    const to = net.connect(port, '127.0.0.1');
    let chain = Promise.resolve();
    open.add(from);
    from.on('data', (bytes) => {
      from.pause();
      chain = chain.then(async () => {
        for (let i = 0; i < bytes.length && !from.destroyed; i += 4096) { if (slow) await sleep(slow); to.write(bytes.subarray(i, i + 4096)); }
        from.resume();
      });
    });
    to.pipe(from);
    from.on('close', () => { open.delete(from); to.destroy(); });
    from.on('error', () => {});
    to.on('error', () => from.destroy());
  });
  await new Promise((r) => line.listen(0, r));
  const address = `http://127.0.0.1:${line.address().port}/`;
  const browser = await chromium.launch();
  const long = 'abcdefghi '.repeat(20000); // 200,000 letters
  try {
    for (const [name, start, title] of [['Long.md', 'Long\n', 'Long\n'], ['New.md', null, 'New\n']]) {
      for (const file of fs.readdirSync(path.join(data, 'notes'))) fs.unlinkSync(path.join(data, 'notes', file));
      if (start !== null) fs.writeFileSync(path.join(data, 'notes', name), start);
      await sleep(1200);
      const context = await browser.newContext();
      let page = await context.newPage();
      await page.goto(address);
      await sleep(700);
      slow = 40;
      await page.evaluate((text) => {
        const editor = document.getElementById('editor');
        editor.focus();
        getSelection().selectAllChildren(editor.lastChild);
        getSelection().collapseToEnd();
        const given = new DataTransfer();
        given.setData('text/plain', text);
        editor.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: given, bubbles: true, cancelable: true }));
      }, start === null ? title + long : long);
      await sleep(150);
      await page.close();
      await sleep(300);
      for (const socket of open) socket.destroy();
      slow = 0;
      await sleep(1200);
      page = await context.newPage();
      await page.goto(address);
      await sleep(2000);
      assert.equal(fs.readFileSync(path.join(data, 'notes', name), 'utf8'), title + long);
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('#editor > div')].map((d) => d.textContent).join('\n')), title + long);
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      await context.close();
      console.log(`${name}: kept`);
    }
  } finally {
    await browser.close();
    line.close();
    server.kill();
    fs.rmSync(data, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exit(1); });
