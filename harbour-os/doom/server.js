// Built from canon/harbour-os/apps/doom.md, "How it is made": gives out the page, the engine's files as they are, and what
// was saved. It reads its port from PORT. What it saves goes into DATA_DIR, or into data/ in the app's folder.
// GPL-2.0, see LICENSE.

import { createServer } from 'node:http';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const data = process.env.DATA_DIR || join(here, 'data');
const engine = join(here, 'node_modules/@nicejsisverycool/tizendoom');
const SAVED = /^(resume\.dsg|doomsav[0-5]\.dsg|prefs\.json)$/;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', wasm: 'application/wasm', json: 'application/json' };
const PAGE = ['index.html', 'style.css', 'main.js', 'engine.js', 'input.js', 'touch.js', 'saves.js', 'layout.js', 'keys.js', 'doom.cfg', 'extra.cfg'];
const ENGINE = ['websockets-doom.js', 'websockets-doom.wasm', 'doom1.wad'];

function send(response, status, body = '', type = 'text/plain; charset=utf-8') {
  response.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'cross-origin-embedder-policy': 'credentialless',
    'cross-origin-resource-policy': 'cross-origin',
  });
  response.end(body);
}
const file = async (response, path) => send(response, 200, await readFile(path), TYPES[path.split('.').pop()] ?? 'application/octet-stream');

async function body(request) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > 4_000_000) throw Object.assign(new Error('Too large.'), { status: 413 });
    parts.push(part);
  }
  return Buffer.concat(parts);
}

let written = 0;
async function saved(request, response, name) {
  if (!name) return send(response, 200, JSON.stringify((await readdir(data).catch(() => [])).filter((one) => SAVED.test(one))), TYPES.json);
  if (!SAVED.test(name)) return send(response, 404, 'No such file.');
  const path = join(data, name);
  if (request.method === 'GET') return file(response, path);
  if (request.method === 'DELETE') {
    await rm(path, { force: true });
    return send(response, 204);
  }
  if (request.method !== 'PUT') return send(response, 405, 'Not that way.');
  // Written beside and then put in its place, so that a save that is cut off leaves the one before.
  const bytes = await body(request);
  await mkdir(data, { recursive: true });
  const beside = `${path}.${++written}.part`;
  await writeFile(beside, bytes);
  await rename(beside, path);
  send(response, 204);
}

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
    if (path === 'saved' || path.startsWith('saved/')) return await saved(request, response, path.slice(6));
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(response, 405, 'Not that way.');
    if (PAGE.includes(path)) return await file(response, join(here, 'page', path));
    if (path.startsWith('engine/') && ENGINE.includes(path.slice(7))) return await file(response, join(engine, path.slice(7)));
    send(response, 404, 'No such file.');
  } catch (error) {
    send(response, error.status ?? (error.code === 'ENOENT' ? 404 : 500), error.message);
  }
});

server.listen(Number(process.env.PORT) || 3000);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
