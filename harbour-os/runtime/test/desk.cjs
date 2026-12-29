// For the tests of Runtime: the built desktop in a real browser. `open()` gives `{ page, act, again, close }`.
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const top = path.join(__dirname, '../..');

/**
 * @param {{ folder?: string, log?: boolean, args?: string[], port?: number, direct?: string }} [how]
 * `folder` is where the browser keeps things, and with the same `port` one comes back to them. `direct` is a host that no proxy is asked for
 */
exports.open = async ({ folder, log = true, before, args = [], device = {}, port = 20000 + Math.floor(Math.random() * 20000), direct = '', size = { width: 1400, height: 900 } } = {}) => {
  const server = spawn(process.execPath, [path.join(top, 'server.js')], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
  const stop = () => server.kill();
  process.on('exit', stop);
  await new Promise((done) => server.stdout.once('data', done));
  const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: `localhost,*.localhost,127.0.0.1${direct && ','}${direct}` } } : {};
  const how = { viewport: size, ...device };
  proxy.args = ['--site-per-process', ...args]; // as every Chrome and Edge on a computer does
  const browser = folder ? null : await chromium.launch(proxy);
  const context = folder ? await chromium.launchPersistentContext(folder, { ...proxy, ...how }) : await browser.newContext(how);
  await before?.(context);
  const base = `http://localhost:${port}/`;
  async function visit() {
    const page = await context.newPage();
    if (log) {
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error('[page]', m.text().slice(0, 400)); });
      page.on('pageerror', (e) => console.error('[page error]', e.message));
    }
    const t0 = Date.now();
    await page.goto(base);
    await page.evaluate(async () => {
      for (;;) {
        if ((await window.harbour?.do('status', {}))?.ready) return;
        await new Promise((done) => { setTimeout(done, 10); });
      }
    });
    page.took = Date.now() - t0;
    return page;
  }
  const act = (page, name, input = {}) => page.evaluate(([n, i]) => window.harbour.do(n, i), [name, input]);
  const run = async (page, command, seconds = 60, more = {}) => {
    const r = await act(page, 'run', { command, seconds, ...more });
    return r;
  };
  return { base, context, visit, act, run, async close() { await context.close(); await browser?.close(); stop(); } };
};
