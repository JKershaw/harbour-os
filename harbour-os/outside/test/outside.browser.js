// The panel in Chromium, connected to the real file, driven by a stand-in for the AI program.
// Needs port 47600 to be free. With SHOTS=folder it also saves pictures.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { aiProgram, servedFrom } from './client.js';
import { until } from './desktop.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url);
const shots = process.env.SHOTS;

const LOOK = {
  light: '--window:#ffffff;--raised:#f0f1f3;--text:#1a1d27;--muted:#6b7280;--border:#d1d5db;--accent:#0d9488;--good:#16a34a;--bad:#dc2626;--desk:#f0f1f3',
  dark: '--window:#1a1d27;--raised:#2a2d3a;--text:#e4e4e7;--muted:#9ca3af;--border:#2a2d3a;--accent:#2dd4bf;--good:#4ade80;--bad:#ff5f57;--desk:#0f1117',
};
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/outside.css"><style>
:root{${LOOK.light};--mono:ui-monospace,monospace;--corner-panel:12px;--corner:8px;--corner-small:4px}
@media (prefers-color-scheme: dark){:root{${LOOK.dark};color-scheme:dark}}
body{margin:0;background:var(--desk);color:var(--text);font:14px/1.5 system-ui,sans-serif}
main{max-width:520px;margin:48px auto 24px;background:var(--window);border-radius:8px;padding:20px;box-shadow:0 4px 24px #0002}
h2{margin:0 0 12px;font-size:16px}.muted{color:var(--muted)}
button{font:inherit;color:inherit;background:var(--raised);border:1px solid var(--border);border-radius:8px;padding:5px 12px;cursor:pointer}
button.primary{background:var(--accent);border-color:var(--accent);color:var(--window)}
#label{position:fixed;top:8px;left:50%;transform:translateX(-50%);white-space:nowrap}
#notices{position:fixed;top:8px;right:8px;width:min(360px,calc(100vw - 16px))}.note{background:var(--window);border:1px solid var(--border);border-radius:12px;padding:12px;box-shadow:0 4px 24px #0003}
#question{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);width:min(420px,calc(100vw - 64px));background:var(--window);border:1px solid var(--border);border-radius:12px;padding:16px;box-shadow:0 16px 64px #0005}
#question label{display:block;margin-bottom:12px}#question button{margin-right:8px}[hidden]{display:none!important}
@media (max-width:600px){main{margin:8px;margin-top:40px}}
</style><main><h2>Let an AI on this computer in</h2><div id="panel"></div></main>
<div id="label"></div><div id="notices"></div><div id="question" hidden></div>
<script type="module" src="/test/page.js"></script>`;

/** The stand-in page and this folder's files, as [type, body]. */
async function file(path) {
  if (path === '/') return ['text/html', html];
  try {
    return [path.endsWith('.css') ? 'text/css' : 'text/javascript', await readFile(new URL(`.${path}`, root))];
  } catch {
    return ['text/plain', ''];
  }
}

// `localhost` is served for real: Chromium counts an answer made up by a test as coming from the internet.
const server = createServer(async (request, response) => {
  const [type, body] = await file(new URL(request.url, 'http://x').pathname);
  response.writeHead(200, { 'content-type': type }).end(body);
});
await new Promise((resolve) => server.listen(0, 'localhost', resolve));
const local = `http://localhost:${server.address().port}`;

/** The real address, answered by the test. */
const serve = (context, origin) => context.route(`${origin}/**`, async (route) => {
  const [contentType, body] = await file(new URL(route.request().url()).pathname);
  return route.fulfill({ contentType, body });
});

const browser = await chromium.launch();
let program;
try {
  for (const view of [
    { name: 'large-light', origin: local, viewport: { width: 1100, height: 800 }, colorScheme: 'light' },
    { name: 'phone-dark', origin: 'https://os.harbour.cat', viewport: { width: 375, height: 740 }, colorScheme: 'dark', deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ]) {
    const { name, origin, ...options } = view;
    const context = await browser.newContext({ ...options, ignoreHTTPSErrors: true });
    if (origin.startsWith('https')) {
      await serve(context, origin);
      await context.grantPermissions(['local-network-access'], { origin });
    }
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/`);
    const shot = (what) => shots && page.screenshot({ path: `${shots}/${name}-${what}.png`, fullPage: true });
    const connect = page.getByRole('button', { name: 'Connect an AI on this computer', exact: true });
    assert.equal(await connect.getAttribute('data-person'), '');

    await connect.click();
    await page.getByText('Nothing answered').waitFor();
    await shot('1-nobody');

    const written = servedFrom(origin);
    program = aiProgram({ name: 'Claude Code', file: written.file });
    await program.ready;
    await until(() => program.stderr().includes('waiting for the desktop'), 'the file to listen');
    await connect.click();
    await page.locator('#question:not([hidden])').waitFor();
    const { answer } = await program.call('status');
    assert.equal(await page.locator('.outside-number').textContent(), answer.code);
    await shot('2-asking');

    await page.getByRole('button', { name: 'Allow' }).click();
    await page.getByText('is connected.').waitFor();
    assert.equal((await program.call('status')).answer.connected, true);
    await shot('3-connected');

    await page.locator('#panel').getByRole('button', { name: 'Disconnect' }).click();
    await connect.waitFor();
    await until(async () => /disconnected/.test((await program.call('status')).answer.message), 'the file to hear');

    // Closing the tab disconnects.
    await connect.click();
    await page.locator('#question:not([hidden])').waitFor();
    await page.getByRole('button', { name: 'Allow' }).click();
    await until(async () => (await program.tools()).length > 1, 'the tools');
    await page.close();
    await until(async () => (await program.tools()).length === 1, 'only status');
    assert.match((await program.call('status')).answer.message, /closed or reloaded/);
    assert.deepEqual(errors, []);
    await program.end();
    program = null;
    written.remove();
    await context.close();
    console.log(`ok ${name} from ${origin}`);
  }
} finally {
  await program?.end();
  await browser.close();
  server.close();
}
