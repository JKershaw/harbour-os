// Builds Desktop with its stand-ins and serves it, with "programs' pages" on another port, which is another site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { serveOver } from './server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const part = path.dirname(here);

const PAGE = (port, url) => `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop ${port}</title><style>:root{color-scheme:light dark}body{font:16px system-ui;margin:24px}</style>
<script>const tell = (m) => parent.postMessage({ standIn: m }, '*');
addEventListener('DOMContentLoaded', () => tell({ kind: 'loaded', title: document.title }));
addEventListener('pointerdown', () => tell({ kind: 'clicked' }), true);
addEventListener('keydown', (e) => { if (e.ctrlKey && e.key === 'k') { e.preventDefault(); tell({ kind: 'find' }); } });
addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); tell({ kind: 'zoom', delta: e.deltaY, x: e.clientX, y: e.clientY }); } }, { passive: false });
window.seen = []; new IntersectionObserver((all) => tell({ kind: 'seen', seen: all.at(-1).isIntersecting })).observe(document.documentElement);</script>
<h1>A page on ${port}</h1><p id="path">${url.replace(/[<&]/g, '')}</p><p><input id="field" placeholder="Something typed here"> <button id="b" onclick="this.textContent = 'Pressed'">Press me</button></p>`;

export async function serve(entry = 'stand-ins.js') {
  const built = await esbuild.build({ entryPoints: [path.join(here, entry)], bundle: true, format: 'esm', write: false, logLevel: 'error' });
  const css = ['look.css', 'xterm.css', 'desktop.css'].map((name) => fs.readFileSync(path.join(part, name), 'utf8')).join('\n');
  const pages = http.createServer((request, answer) => {
    const [, port] = request.url.split('/');
    const plain = request.url.includes('plain');
    answer.writeHead(200, { 'content-type': plain ? 'text/plain' : 'text/html; charset=utf-8', 'cross-origin-resource-policy': 'cross-origin', 'cross-origin-embedder-policy': 'credentialless' });
    answer.end(plain ? 'only text' : PAGE(port, request.url));
  }).listen(0, '127.0.0.1');
  const { url, close } = await serveOver((pathname, request, { send }) => {
    const [body, type] = {
      '/': ['<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Harbour OS</title><link rel="stylesheet" href="/app.css"><body><script type="module" src="/app.js"></script>', 'text/html; charset=utf-8'],
      '/app.js': [built.outputFiles[0].text, 'text/javascript'],
      '/app.css': [css, 'text/css'],
    }[pathname] ?? [];
    if (body) send(body, type);
    return !!body;
  });
  if (!pages.listening) await new Promise((done) => { pages.on('listening', done); });
  return { address: `${url}?pages=${encodeURIComponent(`http://127.0.0.1:${pages.address().port}`)}`, stop() { pages.close(); pages.closeAllConnections(); close(); } };
}
