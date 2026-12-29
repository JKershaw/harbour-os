// Serves Apps as it is, beside the stand-ins, and opens it in a real browser. Used by the tests, and by hand.
// Runtime is stood in for by here.cjs.
// node apps/test/stand-in/open.cjs serves it at http://localhost:3300 until Ctrl+C
const fs = require('node:fs');
const path = require('node:path');

const APPS = path.join(__dirname, '../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };

const SHEEP = {
  'package.json': JSON.stringify({ name: 'sheep', version: '0.0.1', type: 'module', main: 'server.js', harbour: { name: 'Sheep', about: 'A stand-in for the game.', width: 640 } }),
  'server.js': "import http from 'node:http'; http.createServer((q, r) => r.end('Baa')).listen(process.env.PORT);",
};

const NOTES = {
  'package.json': JSON.stringify({ name: 'notes', version: '0.0.1', type: 'module', main: 'server.js', harbour: { name: 'Notes', about: 'A stand-in for lists.' } }),
  'server.js': SHEEP['server.js'],
};

// Doom is made elsewhere too. This stand-in has the package that the real one needs, and shows the package's own page.
const DOOM = {
  'package.json': JSON.stringify({ name: 'doom', version: '0.0.1', type: 'module', main: 'server.js', dependencies: { '@nicejsisverycool/tizendoom': '0.1.6' }, harbour: { about: 'A stand-in for the game.' } }),
  'server.js': "import fs from 'node:fs'; import http from 'node:http'; const types = { js: 'text/javascript', wasm: 'application/wasm' }; http.createServer((q, r) => { const name = q.url.split('?')[0].slice(1).replace(/[^\\w.-]/g, '') || 'index.html'; const file = new URL('node_modules/@nicejsisverycool/tizendoom/' + name, import.meta.url); if (!fs.existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': types[name.split('.').at(-1)] ?? 'text/html' }).end(fs.readFileSync(file)); }).listen(process.env.PORT);",
};

const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Apps</title>
<link rel="stylesheet" href="/look.css"><link rel="stylesheet" href="/apps/store.css"><div id="desktop"></div>
<script type="module">
  import { makeOs } from '/os.js';
  import { create } from '/apps/index.js';
  document.documentElement.dataset.look = new URL(location).searchParams.get('look') ?? 'light';
  const os = window.os = await makeOs();
  os.apps = create(os);
  os.apps.begin();
  await os.runtime.start();
  await os.apps.setUp();
  window.ready = true;
  if (location.href === location.origin + '/' || new URL(location).searchParams.has('open')) os.controls.do('open', { screen: 'store' }, { by: 'person' });
</script>`;

/** @returns {Promise<{ url: string, close: Function, sheep: object, doom: object }>} */
async function serve(port = 0) {
  // Ours, also with the finished parts beside: nothing here is taken from another part's folder.
  const { serveOver } = require('./here.cjs');
  const sheep = { ...SHEEP };
  const doom = { ...DOOM };
  const { url, close, home } = await serveOver((pathname, request, { send }) => {
    const say = (body, type) => { send(body, type); return true; };
    if (pathname === '/') return say(PAGE, types['.html']);
    for (const [folder, app] of [['/sheep-app/', sheep], ['/notes-app/', NOTES], ['/doom-app/', doom]]) if (pathname.startsWith(folder)) {
      const name = pathname.slice(folder.length);
      return name === 'files.json' ? say(JSON.stringify(Object.keys(app)), types['.json']) : say(app[name], 'text/plain');
    }
    const file = pathname.startsWith('/apps/') ? path.join(APPS, path.normalize(`/${pathname.slice(6)}`)) : path.join(__dirname, path.normalize(pathname));
    return fs.existsSync(file) && fs.statSync(file).isFile() && say(fs.readFileSync(file), types[path.extname(file)] ?? 'application/octet-stream');
  }, port);
  return { url, close, sheep, doom, home };
}

/** Opens it in Chromium, with everything ready. */
async function open({ query = '', width = 1280, height = 860, mobile = false, dark = false, before } = {}) {
  const { chromium } = require('playwright');
  const server = await serve();
  const browser = await chromium.launch({ args: dark ? ['--blink-settings=preferredColorScheme=0'] : [] });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => { if (line.type() === 'error' && !/Failed to load resource/.test(line.text())) errors.push(line.text()); });
  await before?.(page);
  await page.goto(`${server.url}?${query}`);
  await page.waitForFunction('window.ready', null, { timeout: 60_000 });
  const act = (name, input, from) => page.evaluate(([name, input, from]) => window.os.controls.do(name, input, from), [name, input, from]);
  return { page, act, errors, server, close: async () => { await browser.close(); server.close(); } };
}

module.exports = { open, serve };
if (require.main === module) serve(Number(process.env.PORT) || 3300).then(({ url, close, home }) => {
  console.log(`Apps, with stand-ins: ${url}?open`);
  console.log(`Programs run on this computer, as you, with ${home} as their home.`);
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => { close(); process.exit(0); });
}, (error) => { console.error(error.message); process.exitCode = 1; });
