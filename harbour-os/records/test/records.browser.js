// The same module in a real browser: it loads as it is, and ids go on counting after a reload.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const folder = path.join(import.meta.dirname, '..');

const server = http.createServer((req, res) => {
  const name = path.basename(req.url);
  if (!name.endsWith('.js')) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>');
  res.writeHead(200, { 'content-type': 'text/javascript' }).end(fs.readFileSync(path.join(folder, name)));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const one = () => page.evaluate(async () => {
    const records = (await import('/index.js')).create({});
    return [records.add('programs', {}).id, records.log({ type: 'action', text: 'x' }).id, localStorage['harbour-os-3-records']];
  });
  const before = await one();
  await page.reload();
  const after = await one();
  assert.deepEqual([before, after], [['p1', 'n2', '2'], ['p3', 'n4', '4']]);
  console.log('records in the browser: ok');
} finally {
  await browser.close();
  server.close();
}
