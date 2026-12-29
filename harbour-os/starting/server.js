// The `server.js` at the top of `harbour-os/` is one line that imports this.
// Built from canon/harbour-os/starting/hosting.md, starting/relay.md, controls/arriving.md and canon/parts.md, "The
// server". It gives out what the build made in `dist/`, and nothing else of this folder. `ws`, which only the relay
// needs, is loaded only if `RELAY` names something.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { answerGithub, wrongSetup } from './github.js';

const ROOT = path.join(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const relay = process.env.RELAY?.trim() ? await import('./relay.js') : null;

// Chrome's token for WebMCP at https://os.harbour.cat, from starting/hosting.md. It ends on 25 May 2027.
const TRIAL = 'AmzkUeJCg15wu46AwIhbcsYeqKusS4FCDkIQj8164gDQ+K9iE0mJQWL+JwfTuSPRnqtUQ+sSkNwv6A9a8mZr6woAAABOeyJvcmlnaW4iOiJodHRwczovL29zLmhhcmJvdXIuY2F0OjQ0MyIsImZlYXR1cmUiOiJXZWJNQ1AiLCJleHBpcnkiOjE4MTEyMDMyMDB9';
/** Every request for this host is sent on there (starting/hosting.md). */
const STACK_HOST = 'stack.harbour.cat';
const STACK_ADDRESS = 'https://os.harbour.cat/stack';
const EVERY = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };
/** For what is fetched from another origin than ours. */
const FOR_ANY = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', cjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
  wasm: 'application/wasm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
};
const PACKED = /^(text\/|application\/(json|manifest|wasm)|image\/svg)/;

/** Adds the headers that every answer has. */
function send(req, res, status, headers, body = '') {
  res.writeHead(status, { ...EVERY, ...headers, ...(status !== 304 && { 'Content-Length': Buffer.byteLength(body) }) });
  res.end(req.method === 'HEAD' || status === 304 ? undefined : body);
}
const text = (req, res, status, words, more) => send(req, res, status, { 'Content-Type': TYPES.txt, 'Cache-Control': 'no-cache', ...more }, words);
const json = (req, res, status, what) => send(req, res, status, { 'Content-Type': TYPES.json, 'Cache-Control': 'no-cache' }, JSON.stringify(what));

/** What has been read, until the file is another one. */
const kept = new Map();
const tagOf = (body) => createHash('sha256').update(body).digest('base64url').slice(0, 22);
function read(name) {
  const file = path.join(DIST, name);
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return null;
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  if (!stat.isFile()) return null;
  let one = kept.get(file);
  if (!one || one.mtime !== stat.mtimeMs || one.size !== stat.size) {
    const body = fs.readFileSync(file);
    one = { mtime: stat.mtimeMs, size: stat.size, body, tag: tagOf(body), packed: null };
    kept.set(file, one);
  }
  return one;
}

/** Sends a file out of `dist/`. Only a name with a hash in it can be kept; everything else is asked about each time. */
function give(req, res, name, more = {}, change = null) {
  let one = read(name);
  if (!one) return text(req, res, 404, 'There is nothing here');
  if (change) {
    const body = Buffer.from(change(one.body.toString('utf8')));
    one = { body, tag: tagOf(body), packed: null };
  }
  const type = TYPES[path.extname(name).slice(1).toLowerCase()] ?? 'application/octet-stream';
  const pack = one.body.length > 1024 && PACKED.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const etag = `"${one.tag}${pack ? '-gz' : ''}"`;
  const headers = {
    'Content-Type': type,
    'Cache-Control': /^assets\/.*-[A-Z0-9]{8}\.\w+$/.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
    'X-Content-Type-Options': 'nosniff',
    ...more,
  };
  if (req.headers['if-none-match'] === etag) return send(req, res, 304, headers);
  if (pack) return send(req, res, 200, { ...headers, 'Content-Encoding': 'gzip' }, (one.packed ??= gzipSync(one.body)));
  return send(req, res, 200, headers, one.body);
}

const nameOf = (req) => String(req.headers.host ?? '').replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase();
const isLocal = (host) => host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127(\.\d+){3}$/.test(host);
/** The domain in `PAGES`, such as `os.example.net` for `*.os.example.net`. */
const pagesDomain = () => process.env.PAGES?.trim().replace(/^\*\./, '').replace(/(:\d+)?\.?$/, '').toLowerCase() || null;
/** Whether this is the address of a program's port, `PORT--NAME.` in front of the domain. */
function isProgramPage(req) {
  const [, under] = /^\d{1,5}--[a-z0-9_-]+\.(.+)$/.exec(nameOf(req)) ?? [];
  return under !== undefined && (under === 'localhost' || under === pagesDomain());
}

/** Our own address, as a browser says it in `Origin`, or `null` if `Host` is no name. Anywhere but here it is HTTPS. */
function ownAddress(req, local) {
  const host = String(req.headers.host ?? '');
  // It is written into a script, so nothing but what a name is made of.
  if (!/^([a-z0-9_.-]+|\[[0-9a-f:.]+\])(:\d+)?$/i.test(host)) return null;
  const told = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  try {
    return new URL(`${['http', 'https'].includes(told) ? told : local ? 'http' : 'https'}://${host}`).origin;
  } catch {
    return null;
  }
}

async function answer(req, res) {
  const host = nameOf(req);
  if (host === STACK_HOST) return send(req, res, 307, { Location: STACK_ADDRESS });
  // Behind something that ends the TLS for us, which says how the visitor came.
  if (!isLocal(host) && String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'http') {
    return send(req, res, 308, { Location: `https://${req.headers.host}${req.url.startsWith('/') ? req.url : '/'}` });
  }
  const reads = req.method === 'GET' || req.method === 'HEAD';
  const onlyReads = () => text(req, res, 405, 'Only GET', { Allow: 'GET, HEAD' });
  let where;
  try {
    where = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    return text(req, res, 400, 'That is no address');
  }

  // At a program's address there is only the runtime's small page and its service worker.
  if (isProgramPage(req)) {
    if (!reads) return onlyReads();
    return give(req, res, `node-in-a-tab/pages/node-in-a-tab.${where === '/node-in-a-tab.sw.js' ? 'sw.js' : 'html'}`, FOR_ANY);
  }

  if (await answerGithub(req, res, send, isLocal(host))) return undefined;
  if (relay?.answerRelay(req, res, send)) return undefined;
  if (!relay && where === '/relay/word') return json(req, res, 404, { error: 'The relay is off' });
  if (!reads) return onlyReads();
  if (!relay && where === '/relay/') return json(req, res, 200, { hosts: [] });
  if (where === '/api/version') {
    const made = read('version.json');
    return made ? send(req, res, 200, { 'Content-Type': TYPES.json, 'Cache-Control': 'no-cache' }, made.body) : text(req, res, 503, 'Run `npm run build` first');
  }
  if (where === '/node-in-a-tab/pages.json') return json(req, res, 200, { pages: process.env.PAGES?.trim() || null });
  // The same headers for both: the second is the same page with Stack in front of it.
  if (where === '/' || where === '/stack') return give(req, res, where === '/' ? 'index.html' : 'stack.html', { Link: '</llms.txt>; rel="help"', 'Origin-Trial': TRIAL });
  if (where === '/works-here') return give(req, res, 'works-here.html');
  // Outside's bridge has to know where this desktop is.
  if (where === '/harbour-bridge.mjs') {
    const address = ownAddress(req, isLocal(host));
    if (!address) return text(req, res, 400, 'That is no address');
    return give(req, res, 'harbour-bridge.mjs', {}, (code) => code.replaceAll('__HARBOUR_ADDRESS__', address));
  }

  const parts = where.slice(1).split('/');
  if (!where.startsWith('/') || parts.some((part) => part.startsWith('.') || part.includes('\\') || part.includes('\0'))) return text(req, res, 404, 'There is nothing here');
  return give(req, res, parts.join('/'), where.startsWith('/relay/') ? FOR_ANY : {});
}

export function handle(req, res) {
  answer(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) text(req, res, 500, 'Something went wrong on the server');
    else res.destroy();
  });
}

const bare = (status, more = {}) => [`HTTP/1.1 ${status}`, ...Object.entries({ ...EVERY, ...more }).map(([name, value]) => `${name}: ${value}`), 'Connection: close', 'Content-Length: 0', '', ''].join('\r\n');
const refuse = (socket, status, more) => { socket.on('error', () => {}); socket.end(bare(status, more)); };
/** Answers a request to upgrade that isn't the relay's to hear, and says whether it did. */
function turnAway(req, socket) {
  if (nameOf(req) === STACK_HOST) refuse(socket, '307 Temporary Redirect', { Location: STACK_ADDRESS });
  else if (isProgramPage(req)) refuse(socket, '404 Not Found');
  else return false;
  return true;
}

export function serve(port = process.env.PORT || 3000) {
  if (process.env.TEST_RELAY && process.env.NODE_ENV === 'production') throw new Error('TEST_RELAY is only for trying it out, and NODE_ENV is production. Take it away.');
  if (wrongSetup()) console.error(wrongSetup());
  const server = http.createServer(handle);
  // Node answers these by itself, and would leave the headers out.
  server.on('clientError', (error, socket) => (socket.writable ? refuse(socket, '400 Bad Request') : socket.destroy()));
  server.on('checkExpectation', (req, res) => (nameOf(req) === STACK_HOST ? handle(req, res) : send(req, res, 417, {})));
  if (relay) {
    relay.openRelay({
      on: (event, fn) => server.on(event, event !== 'upgrade' ? fn : (req, socket, head) => (turnAway(req, socket) ? undefined : fn(req, socket, head))),
    });
  } else server.on('upgrade', (req, socket) => turnAway(req, socket) || refuse(socket, '404 Not Found'));
  server.listen(Number(port), () => console.log(`Harbour OS is at http://localhost:${server.address().port}`));
  return server;
}

// Run as itself, or through the line at the top.
if (process.argv[1] && [import.meta.filename, path.join(ROOT, 'server.js')].includes(fs.realpathSync(process.argv[1]))) serve();
