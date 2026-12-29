// A page in a real browser with Programs, stand-ins for the other parts, and the real commands in the real runtime.
// In the page: `os`, and `rec`, `until`, `type`, `says`, `state` and `sleep` to make tests short.
import { withRuntime } from '../../runtime/test/with-runtime.js';

const files = {
  'apps/hello/server.js': 'require("http").createServer((q, r) => { if (q.url === "/crash") setTimeout(() => { throw new Error("boom") }); r.end("hello"); }).listen(process.env.PORT)',
  'apps/deaf/deaf.js': 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); console.log("ready")',
  'apps/tool/package.json': '{"name":"tool"}',
  'apps/tool/node_modules/.bin/tool': '#!/usr/bin/env node\nconsole.log("tool", ...process.argv.slice(2), process.cwd(), process.stdout.columns)',
  'global/package.json': '{"name":"from-a-folder","version":"1.0.0","bin":{"greet":"greet.js"}}',
  'global/greet.js': '#!/usr/bin/env node\nconsole.log("greetings")',
  'ask.js': 'const r = require("readline").createInterface({ input: process.stdin, output: process.stdout }); r.question("name? ", (a) => setTimeout(() => r.question("age? ", (b) => { console.log(`${a} is ${b}`); r.close(); }), 300));',
  'cooked.js': 'console.log("say"); let n = 0; process.stdin.on("data", (d) => { console.log("got " + String(d).trim()); if ((n += 1) === 3) process.exit(); })',
  'keys.js': 'process.stdin.setRawMode(true); process.stdout.write("\\x1b[?2004hready\\r\\n> "); process.stdin.on("data", (d) => { console.log("keys: " + JSON.stringify([String(d)])); if (String(d) === "q") { console.log("bye"); process.exit(); } process.stdout.write("> "); })',
  'server.js': 'require("http").createServer((q, r) => r.end("x")).listen(process.argv[2] || 3000, () => console.log("up"))',
};

/**
 * @param {string[]} [args] for Chromium
 * @returns {Promise<{ page: object, close: () => Promise<void> }>}
 */
export async function open(args = []) {
  const { page, close } = await withRuntime({ args, files, scripts: { programs: 'programs/index.js', standIns: 'programs/test/stand-ins.js' } });
  if (process.env.SEE) page.on('console', (message) => console.log(message.text()));
  await page.evaluate(async () => {
    const { runtime, programs, standIns } = await inside();
    await (await runtime.run({ command: 'node', args: ['-e', 'fs.chmodSync("apps/tool/node_modules/.bin/tool", 0o755)'], folder: '/home/me' })).ended;
    runtime.quietly = async (line) => (await runtime.run({ command: 'bash', args: ['-c', line], folder: '/home/me' })).ended;
    const os = standIns.world(runtime);
    os.programs = programs.create(os);
    os.programs.begin();
    for (const [id, start] of [['deaf', { command: 'node', args: ['deaf.js'] }], ['tool', { command: 'tool', args: ['a b'] }], ['nosuch', { command: 'nosuch', args: [], folder: '/home/me' }]]) os.records.add('apps', { id, name: id, start });
    const rec = (id) => os.records.get('programs', id);
    const until = async (fn, what, ms = 20000) => {
      const from = performance.now();
      while (!fn()) {
        if (performance.now() - from > ms) throw new Error(`never: ${what ?? fn} ${JSON.stringify(os.records.all('programs').map(({ id, line, app, state, pages }) => [id, line ?? app, state, pages.map(({ port }) => port).join(), os.programs.text(id).slice(-120)]))}`);
        await new Promise((r) => { setTimeout(r, 20); });
      }
    };
    const type = (program, text) => os.actions.type({ program, text });
    const says = (id, text, ms) => until(() => os.programs.text(id).includes(text), `${text} in ${os.programs.text(id)}`, ms).catch((e) => { throw new Error(`${e.message}\n---\n${os.programs.text(id)}`); });
    const state = (id, wanted) => until(() => rec(id).state === wanted, `${id} ${wanted}`).catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(rec(id))} ${os.programs.text(id)}`); });
    const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
    addEventListener('unhandledrejection', ({ reason }) => console.log('unhandled:', reason?.message ?? JSON.stringify(reason), reason?.stack));
    Object.assign(window, { os, rec, until, type, says, state, sleep });
  });
  return { page, close };
}
