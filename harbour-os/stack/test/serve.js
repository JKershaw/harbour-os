// `node test/serve.js`: the landing page at `/stack` on PORT (or 3000), with stand-ins for Starting, Desktop, Controls,
// Records and Files, which do what canon/parts.md names and no more. No program runs here. To try other starts:
// `?slow=8000` (ms until the desktop is ready), `?blocked=1` (open in another tab), `?cannot=1` (can't run here).
// One thing goes further than parts.md: `head.html` is put into the head of `/stack`, as NOTES.md asks of Starting.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const part = path.join(import.meta.dirname, '..');
const read = (name) => fs.readFileSync(path.join(part, name), 'utf8');
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cache-Control': 'no-cache' };
const TYPES = { js: 'text/javascript', html: 'text/html; charset=utf-8', css: 'text/css', png: 'image/png' };

export function page(stack) {
  const head = stack ? read('head.html') : '<title>Harbour OS</title>';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head}
<style>${read('test/stand-ins/page.css')}</style>
<style>${read('page.css')}</style>
<script>${read('test/stand-ins/early.js')}</script>
<script>${read('page.js')}</script>
<script type="module" src="/test/stand-ins/main.js"></script>
</head><body>
${stack ? read('page.html') : ''}<section class="starting-for-ais"><h2>For AIs</h2><p>This is a computer in a browser tab.</p></section>
<div class="starting-line" role="status"><span>Starting up</span></div>
</body></html>`;
}

function answer(req, res) {
  const where = req.url.split('?')[0];
  const send = (type, body, status = 200) => {
    res.writeHead(status, { ...headers, 'Content-Type': TYPES[type] ?? 'text/plain' });
    res.end(body);
  };
  if (where === '/stack' || where === '/') return send('html', page(where === '/stack'));
  if (where === '/stack-ship.png') return send('png', fs.readFileSync(path.join(part, 'ship.png')));
  if (!/^\/(test\/stand-ins\/)?[a-z-]+\.(js|html)$/.test(where) || !fs.existsSync(path.join(part, where))) return send('', 'There is nothing here', 404);
  // What the build's bundler does for `import html from './page.html'`.
  if (where === '/page.html') return send('js', `export default ${JSON.stringify(read('page.html'))};`);
  return send(path.extname(where).slice(1), read(where.slice(1)));
}

export function serve(port = process.env.PORT || 3000) {
  const server = http.createServer(answer);
  return new Promise((done) => server.listen(Number(port), () => done(server)));
}

if (process.argv[1] === import.meta.filename) {
  const server = await serve();
  console.log(`Stack is at http://localhost:${server.address().port}/stack`);
}
