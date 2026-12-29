// Serves Files with its stand-ins, by itself: nothing of another part is needed.
// `node test/stand-in/serve.js 3400`, then open http://localhost:3400/

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const part = path.join(here, '../..');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };

export async function serve(port = 0) {
  const server = http.createServer((request, response) => {
    const where = new URL(request.url, 'http://localhost').pathname;
    const file = where === '/' ? path.join(here, 'page.html') : where.startsWith('/files/') ? path.join(part, where.slice(7)) : where.startsWith('/stand-in/') ? path.join(here, where.slice(10)) : null;
    if (!file || where.includes('..') || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(fs.readFileSync(file));
  });
  await new Promise((done, failed) => server.once('error', failed).listen(port, '127.0.0.1', done));
  const close = () => new Promise((done) => { server.close(done); server.closeAllConnections(); });
  return { address: `http://localhost:${server.address().port}`, close };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(Number(process.env.PORT || process.argv[2] || 3400))).address);
