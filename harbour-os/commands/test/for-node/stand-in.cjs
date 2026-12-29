// A folder like `/home/me/.harbour-os`, with the real pieces and stand-ins for the commands they lead to. The stand-ins
// only say who was asked for what, so that these tests don't depend on `bash` and `rg` being right.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const lib = path.join(__dirname, '..', '..', 'lib');
const real = (name) => fs.readFileSync(path.join(lib, name), 'utf8');
const says = (name) => `#!/usr/bin/env node\nconsole.log(JSON.stringify(['our ${name}', ...process.argv.slice(2)]));\n`;

exports.files = {
  '.harbour-os/lib/for-node.cjs': real('for-node.cjs'),
  '.harbour-os/lib/run-line.cjs': real('run-line.cjs'),
  '.harbour-os/lib/print-to-file.cjs': real('print-to-file.cjs'),
  '.harbour-os/lib/bash/main.mjs': 'export const main = (name) => console.log(JSON.stringify([name, ...process.argv.slice(2), process.env.HARBOUR_LINE ?? null]));\n',
  '.harbour-os/bin/bash': says('bash'),
  '.harbour-os/bin/sh': says('sh'),
  '.harbour-os/bin/rg': says('rg'),
  'agent/vendor/ripgrep/x64-linux/rg': '\x7fELF not for here',
  'native/rg': '\x7fELF not for here',
  'mine/rg': '#!/usr/bin/env node\nconsole.log("my own rg");\n',
  'mine/script': '#!/bin/sh -e\necho no\n',
  'mine/both.js': 'console.log("out"); console.error("err"); process.exitCode = 3;\n',
  'mine/copy.js': 'process.stdin.pipe(process.stdout);\n',
  'mine/much.js': 'let n = 0; const go = () => { while (n < 20000) if (!process.stdout.write(`line ${n++} é\\n`)) return process.stdout.once("drain", go); }; go();\n',
  'mine/leaves.js': 'console.log("started"); require("node:child_process").spawn("node", ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true }).unref();\n',
  'mine/late.js': 'console.log("early", ...process.argv.slice(2)); setTimeout(() => console.log("late", process.env.HARBOUR_DETACHED), 1500);\n',
  'mine/parent.js': `const fs = require('node:fs');
const fd = fs.openSync('eight.txt', 'w');
require('node:child_process').spawn('node', ['mine/late.js', 'a b', 'c'], { detached: true, stdio: ['ignore', fd, fd] }).unref();
fs.closeSync(fd);
`,
  'mine/ever.js': 'for (;;) process.stdout.write("y\\n");\n',
  'mine/hears.js': 'process.once("SIGTERM", () => setTimeout(process.exit, 200, 7)); setInterval(() => {}, 1000); console.log("ready");\n',
  'checks.mjs': fs.readFileSync(path.join(__dirname, 'checks.mjs'), 'utf8'),
};
exports.runnable = Object.keys(exports.files).filter((name) => /\/bin\/|\/rg$|script$/.test(name));
