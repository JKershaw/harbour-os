// What open.cjs uses in the place of Runtime: a server of our own, and programs and files on this computer,
// under a new temporary folder that stands for /home/me. Not WebContainers: no real terminal, and nothing is shut in.
// A package that is installed here runs as whoever started this, and can reach whatever they can.
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

/** As real-server.js of Runtime does: `handler(pathname, request, { send })` answers, or says false. */
async function serveOver(handler, port = 0) {
  const home = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'harbour-home-'));
  fs.mkdirSync(path.join(home, '.harbour-os/bin'), { recursive: true });
  fs.symlinkSync('/bin/bash', path.join(home, '.harbour-os/bin/bash'));
  // Apps names its home folder in its code. Here it is another, so the code is handed out with that name in it.
  const temporary = path.join(path.dirname(home), 'harbour-apps-');
  const here = (text) => text.replaceAll('/tmp/harbour-apps-', () => temporary).replaceAll('/home/me', () => home).replaceAll('\\/home\\/me', () => home.replaceAll('/', '\\/'));
  const real = (name) => {
    const full = path.resolve(home, name.replace(/^\/home\/me(?=\/|$)/, () => home));
    if (full !== home && !full.startsWith(home + path.sep)) throw Object.assign(new Error(`EPERM: outside the home folder: ${name}`), { code: 'EPERM' });
    return full;
  };

  const programs = new Map();
  let events = [];
  let waiting = [];
  let count = 0;
  const tell = (event) => { events.push(event); for (const go of waiting.splice(0)) go(); };
  const signal = (one, name) => { try { process.kill(-one.child.pid, name); } catch { /* It has ended. */ } };
  const listens = (at) => new Promise((done) => {
    const socket = net.connect({ port: at, host: 'localhost' });
    socket.once('connect', () => { socket.destroy(); done(true); });
    socket.once('error', () => done(false));
  });
  const watching = setInterval(async () => {
    for (const one of programs.values()) {
      if (!one.port || one.over) continue;
      const open = await listens(one.port);
      if (open === one.open || one.over) continue;
      one.open = open;
      tell({ kind: 'port', port: one.port, open, program: one.id });
    }
  }, 300);
  watching.unref();

  const calls = {
    reset() { for (const one of programs.values()) signal(one, 'SIGKILL'); programs.clear(); events = []; for (const go of waiting.splice(0)) go(); },
    async events({ since }) {
      if (events.length <= since) await new Promise((done) => { waiting.push(done); setTimeout(done, 20_000).unref(); });
      return { events: events.slice(since), next: events.length };
    },
    run({ id: asked, command, args = [], folder, env = {} }) {
      const id = asked ?? `r${(count += 1)}`;
      const [name, words] = command === 'shell' ? ['bash', ['-i']] : [command, args];
      const child = spawn(name, words, { cwd: folder ? real(folder) : home, env: { ...process.env, ...env, HOME: home }, detached: true });
      const one = { id, child, port: Number(env.PORT) || 0, open: false, over: false };
      programs.set(id, one);
      const end = (code) => {
        if (one.over) return;
        one.over = true;
        if (one.open) tell({ kind: 'port', port: one.port, open: false, program: id });
        tell({ kind: 'ended', program: id, code });
      };
      for (const stream of [child.stdout, child.stderr]) { stream.setEncoding('utf8'); stream.on('data', (text) => tell({ kind: 'output', program: id, text: text.replace(/\r?\n/g, '\r\n') })); }
      child.stdin.on('error', () => {});
      child.on('error', (error) => { tell({ kind: 'output', program: id, text: `${error.message}\r\n` }); end(127); });
      child.on('close', (code) => end(code ?? 143));
    },
    write({ id, text }) { programs.get(id)?.child.stdin.write(text.replace(/\r/g, '\n')); },
    ask({ id }) { const one = programs.get(id); if (one && !one.over) signal(one, 'SIGTERM'); },
    force({ id }) { const one = programs.get(id); if (one && !one.over) signal(one, 'SIGKILL'); },
    read: ({ at }) => ({ data: fs.readFileSync(real(at)).toString('base64') }),
    write_file({ at, data }) { fs.mkdirSync(path.dirname(real(at)), { recursive: true }); fs.writeFileSync(real(at), Buffer.from(data, 'base64')); },
    list: ({ at }) => fs.readdirSync(real(at), { withFileTypes: true }).map((one) => ({ name: one.name, folder: one.isDirectory() })),
    makeFolder({ at }) { fs.mkdirSync(real(at), { recursive: true }); },
    rename({ from, to }) { fs.renameSync(real(from), real(to)); },
    remove({ at }) { fs.lstatSync(real(at)); fs.rmSync(real(at), { recursive: true }); },
  };

  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const send = (body, type, status = 200) => {
      const text = /javascript|html/.test(type) ? here(String(body)) : body;
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(text);
    };
    // Only this computer, by its own name, and only our own page may run anything.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host ?? '')) return send('no', 'text/plain', 403);
    try {
      if (pathname === '/real-runtime.js') return send(fs.readFileSync(path.join(__dirname, 'here-page.js')), 'text/javascript');
      if (pathname.startsWith('/rt/')) {
        const call = pathname.slice(4);
        if (request.method !== 'POST' || request.headers['x-stand-in'] !== '1' || !Object.hasOwn(calls, call)) return send('no', 'text/plain', 403);
        const parts = [];
        for await (const part of request) parts.push(part);
        try {
          return send(JSON.stringify({ done: (await calls[call](JSON.parse(Buffer.concat(parts) || '{}'))) ?? null }), 'application/json');
        } catch (error) {
          return send(JSON.stringify({ failed: { code: error.code, message: error.message } }), 'application/json');
        }
      }
      if (!handler(pathname, request, { send })) send('not found', 'text/plain', 404);
    } catch (error) {
      send(error.message, 'text/plain', 500);
    }
  });
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, 'localhost', done); });

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(watching);
    calls.reset();
    server.close();
    server.closeAllConnections();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  };
  return { url: `http://localhost:${server.address().port}/`, close, home };
}

module.exports = { serveOver };
