// Serves the stand-in desktop, and next to it, on another port and so from another site, the pages of a pretend app.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pageScript } from '../page-script.js';

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const HEADERS = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-cache' };
const listen = (server) => new Promise((go) => server.listen(0, '127.0.0.1', () => go(server.address().port)));

/** @param {Record<string, string | Function>} pages by path */
export async function serve(pages) {
  const roots = { '/controls/': new URL('../', import.meta.url) };
  const desktop = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    const root = Object.keys(roots).find((one) => pathname.startsWith(one));
    try {
      const file = await readFile(new URL(`.${pathname.slice(root.length - 1)}`, roots[root]));
      response.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[pathname.split('.').pop()] ?? 'text/plain' }).end(file);
    } catch { response.writeHead(404, HEADERS).end('Not here'); }
  });
  const port = await listen(desktop);
  const origin = `http://localhost:${port}`;
  const app = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    let page = pages[pathname];
    if (typeof page === 'function') page = await page();
    if (page === undefined) { response.writeHead(404, HEADERS).end('Not here'); return; }
    // The answer begins at once, and the rest of it comes later.
    if (page.later) {
      response.writeHead(200, { ...HEADERS, 'Content-Type': 'text/plain' });
      response.write('first ');
      setTimeout(() => response.end('last'), page.later);
      return;
    }
    // One piece every half second, for as long as it says.
    if (page.drip) {
      response.writeHead(200, { ...HEADERS, 'Content-Type': 'text/plain' });
      const timer = setInterval(() => response.write('drop '), 500);
      setTimeout(() => response.end('done'), page.drip);
      response.on('close', () => clearInterval(timer));
      return;
    }
    if (page.headers) { response.writeHead(200, { ...HEADERS, 'Content-Type': 'application/octet-stream', ...page.headers }); response.end(request.method === 'HEAD' ? undefined : page.body); return; }
    const html = !/\.(txt|js|css|png)$/.test(pathname);
    response.writeHead(200, { ...HEADERS, 'Content-Type': html ? 'text/html; charset=utf-8' : { js: 'text/javascript', css: 'text/css', png: 'image/svg+xml' }[pathname.split('.').pop()] ?? 'text/plain' });
    response.end(html ? `<!doctype html><script>${pageScript(origin).replaceAll('</script', '<\\/script')}</script>${page}` : page);
  });
  // A WebSocket that opens and then says nothing.
  const sockets = new Set();
  app.on('upgrade', (request, socket) => {
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(socket);
    socket.on('error', () => {});
  });
  const other = await listen(app);
  return { desk: `${origin}/controls/test/desk.html`, origin, pages: `http://127.0.0.1:${other}`, close: () => { for (const one of sockets) one.destroy(); for (const one of [desktop, app]) { one.closeAllConnections(); one.close(); } } };
}
