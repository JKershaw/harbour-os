// Built from canon/harbour-os/apps.md, "Built in": Hello, a small web server that needs no packages.
// Its files are texts, because they are written into the workspace and never run in the desktop.

import { icons } from './icons.js';

const server = String.raw`// Hello: a small web server that needs no packages.
// Change something here, save it, and press "Start again" in the menu of its tile in the dock.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT) || 3000;
let visits = 0;

const server = createServer(async (request, response) => {
  if (request.url === '/') {
    visits += 1;
    console.log('Somebody opened the page. That makes ' + visits + '.');
    const page = await readFile(new URL('page.html', import.meta.url), 'utf8');
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(page.replaceAll('{node}', process.version).replaceAll('{port}', port));
  } else if (request.url === '/facts') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ visits, seconds: Math.round(process.uptime()), memory: Math.round(process.memoryUsage().rss / 1e6) }));
  } else {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Nothing here.\n');
  }
});

server.listen(port, () => console.log('Hello is at http://localhost:' + port));
`;

const page = String.raw`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hello</title>
<style>
  :root { color-scheme: light dark; --back: #ffffff; --text: #1a1d27; --muted: #6b7280; --raised: #f0f1f3; --accent: #0d9488; }
  @media (prefers-color-scheme: dark) { :root { --back: #1a1d27; --text: #e4e4e7; --muted: #9ca3af; --raised: #2a2d3a; --accent: #2dd4bf; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; align-items: center; background: var(--back); color: var(--text); font: 15px/1.55 system-ui, sans-serif; }
  main { width: 100%; max-width: 460px; margin: auto; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 26px; font-weight: 600; letter-spacing: -0.01em; }
  p { margin: 0 0 14px; }
  .muted { color: var(--muted); }
  code { font: 13px ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
  dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 20px 0; }
  dl div { background: var(--raised); border-radius: 8px; padding: 10px 12px; }
  dt { color: var(--muted); font-size: 12px; }
  dd { margin: 0; font-size: 20px; font-variant-numeric: tabular-nums; }
</style>
<main>
  <h1>Hello</h1>
  <p>This page comes from a web server that is running in your browser. It is a real Node program, {node}, on port {port}.</p>
  <dl>
    <div><dt>Visits</dt><dd id="visits">–</dd></div>
    <div><dt>Seconds</dt><dd id="seconds">–</dd></div>
    <div><dt>Megabytes</dt><dd id="memory">–</dd></div>
  </dl>
  <p class="muted">Turn the window over to see what the server prints. To change this page, open <code>/home/me/apps/hello/page.html</code> in Files, save it, and load the page again.</p>
</main>
<script>
  const ask = async () => {
    if (document.hidden) return;
    try {
      const facts = await (await fetch('/facts')).json();
      for (const name in facts) document.getElementById(name).textContent = facts[name];
    } catch {}
  };
  ask();
  setInterval(ask, 1000);
</script>
</html>
`;

const pack = (name, title, about, more = {}) => `${JSON.stringify({ name, version: '1.0.0', private: true, ...more, harbour: { name: title, about, icon: 'icon.svg', ...more.harbour } }, null, 2)}\n`;

export const hello = {
  'package.json': pack('hello', 'Hello', 'A small web server that needs no packages. A place to start from.', { type: 'module', main: 'server.js' }),
  'server.js': server,
  'page.html': page,
  'icon.svg': icons.hello,
};

/** Terminal has nothing but a record of itself: its program is the shell of the runtime. */
export const terminal = {
  'package.json': pack('terminal', 'Terminal', 'A shell, for typing commands.'),
  'icon.svg': icons.terminal,
};
