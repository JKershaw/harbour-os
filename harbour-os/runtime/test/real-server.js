// For the tests of the other parts: our real server, with what the test brings in front of it. So the headers, the runtime's own
// files and the pages of programs are the real ones. Needs `npm run build`. A page finds here:
//   /real-runtime.js   `start(os)` gives the real runtime, started, with our commands in it, and `inside(CODE)`, which runs a Node program and gives what it printed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { serve } from '../../server.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = path.join(root, 'dist/assets');
const PART = `
import { create } from './runtime/index.js';
import { putCommands } from './starting/commands.js';
export { create };
/** Permissions' sites, as far as a test of another part wants it: what the server's relay names goes through, and nothing is asked. */
const sites = {
  hosts: async () => (await (await fetch('/relay/', { cache: 'no-store' })).json()).hosts,
  may: async () => false,
  word: async () => (await (await fetch('/relay/word', { method: 'POST', cache: 'no-store' })).json()).word,
};
export async function start(os = {}, runtime) {
  os.permissions ??= { sites };
  runtime ??= create(os);
  await runtime.start({ name: 'me' });
  await putCommands(runtime, await (await fetch('/commands.json')).json());
  return runtime;
}
/** What a small Node program prints. */
export async function inside(runtime, code) {
  await runtime.files.write('/home/me/.harbour-os/test/x.cjs', new TextEncoder().encode(code));
  const program = await runtime.run({ command: 'node', args: ['/home/me/.harbour-os/test/x.cjs'], folder: '/home/me', size: { cols: 200, rows: 50 } });
  let said = '';
  program.onOutput((some) => { said += some; });
  const { code: exit } = await program.ended;
  if (exit) throw new Error(said);
  return said;
}`;
let part;

/**
 * @param {(pathname: string, request, response) => boolean} own answers and gives true, or leaves it to the real server
 * @returns {Promise<{ port: number, url: string, close: () => void }>}
 */
export async function serveOver(own, port = 0) {
  part ??= (await esbuild.build({ stdin: { contents: PART, resolveDir: root }, bundle: true, write: false, format: 'esm', target: 'es2024', external: ['/node-in-a-tab/*'] })).outputFiles[0].text;
  const { log } = console;
  console.log = () => {}; // it says where it is, which is no news here
  const server = serve(port);
  await new Promise((done) => { server.once('listening', done); });
  console.log = log;
  const [real] = server.listeners('request');
  server.off('request', real);
  server.on('request', (request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    const send = (body, type) => { response.writeHead(200, { ...HEADERS, 'Content-Type': type }); response.end(body); };
    // What comes to another name belongs to the page of a program.
    if (/^(localhost|127\.0\.0\.1)(:|$)/.test(request.headers.host ?? '')) {
      if (pathname === '/real-runtime.js') return send(part, 'text/javascript');
      if (pathname === '/commands.json') return send(fs.readFileSync(path.join(assets, fs.readdirSync(assets).find((name) => /^commands-.*\.json$/.test(name)))), 'application/json');
      if (own(pathname, request, { send })) return;
    }
    real(request, response);
  });
  const at = server.address().port;
  return { port: at, url: `http://localhost:${at}/`, close: () => { server.closeAllConnections(); server.close(); } };
}
const HEADERS = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cache-Control': 'no-cache' };
