// Runs things inside the runtime, for trying the commands where they will live. Needs `npm run build` in harbour-os.
// Use: node tools/inside.cjs OUT script.mjs
// OUT is put in /home/me/.harbour-os and script.mjs is run there with Node; what it prints is printed.
const fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
/** What the desktop gives every program: harbour-os/commands.md, "What the desktop does for them". */
const HOME = "/home/me/.harbour-os";
const ENV = { DISPLAY: ":0", PATH: `${HOME}/bin:/usr/local/bin:/usr/bin:/bin:/home/me/node_modules/.bin`, SHELL: `${HOME}/bin/bash`, NODE_OPTIONS: `--require ${HOME}/lib/for-node.cjs`, NPM_CONFIG_GLOBALCONFIG: "/home/.npmrc" };

function pack(dir) { // a folder as the tree that `start` wants, with contents in base64
  const out = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out[e.name] = { directory: pack(p) };
    else out[e.name] = { file: { b64: fs.readFileSync(p).toString("base64") } };
  }
  return out;
}

/** A page with the runtime in it: `start(TREE)`, `run(COMMAND, ARGS, ENV, MS)`, and `wc`, with files by their place in the workspace. */
async function open() {
  const { serveOver } = await import("../../runtime/test/real-server.js");
  const html = `<!doctype html><script type="module">
    import { create } from "/real-runtime.js";
    const at = (p) => p.startsWith("/") ? p : "/home/me/" + p;
    const bytes = (b) => typeof b === "string" ? new TextEncoder().encode(b) : b;
    const put = async (tree, where) => { for (const [name, n] of Object.entries(tree)) { const p = where + name; if (n.directory) { await wc.fs.mkdir(p); await put(n.directory, p + "/"); } else await wc.fs.writeFile(p, Uint8Array.from(atob(n.file.b64), (c) => c.charCodeAt(0))); } };
    window.start = async (tree) => {
      const runtime = create({});
      await runtime.start({ name: "me" });
      window.wc = {
        fs: {
          mkdir: (p) => runtime.files.makeFolder(at(p)), writeFile: (p, b) => runtime.files.write(at(p), bytes(b)), readdir: async (p) => (await runtime.files.list(at(p))).map((one) => one.name),
          readFile: async (p, how) => { const b = await runtime.files.read(at(p)); return how ? new TextDecoder().decode(b) : b; },
        },
        async spawn(command, args, { env, terminal }) {
          const p = await runtime.run({ command: command === "jsh" ? "/bin/sh" : command, args, env, folder: "/home/me", size: terminal });
          return { output: new ReadableStream({ start(c) { p.onOutput((s) => c.enqueue(s)); } }), input: { getWriter: () => ({ write: (s) => p.write(s) }) }, kill: () => p.ask(), exit: p.ended.then(({ code }) => code) };
        },
      };
      await put(tree, "");
      // What is in bin/ may be run, as after starting/commands.js.
      if (tree[".harbour-os"]) await run_("node", ["-e", "const f=require('fs'),b='/home/me/.harbour-os/bin/';for(const n of f.readdirSync(b))f.chmodSync(b+n,0o755)"]);
    };
    const run_ = (command, args) => window.run(command, args, {});
    window.run = async (cmd, args, env, ms) => { const p = await wc.spawn(cmd, args, { env: { HOME: "/home/me", PATH: "/usr/local/bin:/usr/bin:/bin", ...env }, terminal: { cols: 200, rows: 50 } });
      let out = ""; p.output.pipeTo(new WritableStream({ write(s) { out += s; window.said?.(s); } }));
      const t = setTimeout(() => p.kill(), ms || 60000); const code = await p.exit; clearTimeout(t); await new Promise(r => setTimeout(r, 100)); return { out, code }; };
    window.ready = true;
  </script>`;
  const server = await serveOver((where, request, { send }) => where === "/" && !send(html, "text/html"));
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await page.goto(server.url);
  await page.waitForFunction("window.ready");
  return { page, close: async () => { await browser.close(); server.close(); } };
}
/** Puts files there, by their path, and runs one of them with Node. `runnable` are those that may be run by their name. */
async function inside(files, runnable, args) {
  const { page, close } = await open();
  try {
    return await page.evaluate(async ({ files, runnable, args, env }) => {
      await window.start({});
      for (const [name, text] of Object.entries(files)) await wc.fs.writeFile(name, text);
      await window.run("node", ["-e", "for(const n of process.argv.slice(1))require('fs').chmodSync(n,0o755)", ...runnable], {});
      return window.run("node", args, env);
    }, { files, runnable, args, env: ENV });
  } finally { await close(); }
}
module.exports = { open, pack, inside, ENV };

if (require.main === module) (async () => {
  const [out, script, ...rest] = process.argv.slice(2);
  const t = await open();
  const tree = { "try.mjs": { file: { b64: fs.readFileSync(script).toString("base64") } } };
  if (out !== "-") tree[".harbour-os"] = { directory: pack(out) };
  const limit = setTimeout(() => { console.error("The runtime did not start"); process.exit(3); }, 90000);
  await t.page.evaluate(tree => window.start(tree), tree); clearTimeout(limit);
  await t.page.exposeFunction("said", s => process.stdout.write(s));
  if (out !== "-") await t.page.evaluate(() => window.run("node", ["-e", "const f=require('fs');for(const n of f.readdirSync('.harbour-os/bin'))f.chmodSync('.harbour-os/bin/'+n,0o755)"], {}));
  const env = out === "-" ? {} : ENV;
  const r = await t.page.evaluate(([a, env, ms]) => window.run("node", ["try.mjs", ...a], env, ms), [rest, env, Number(process.env.LIMIT || 50000)]);
  await t.close(); process.exit(r.code);
})().catch(e => { console.error(e); process.exit(2); });
