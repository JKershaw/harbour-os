// Built from canon/harbour-os/commands.md, "What the desktop does for them": the output of a child reaches its file.
//
// for-node.cjs copies what a child prints into the file. One that was started `detached` may outlive its parent, and
// then nobody would copy. So this small program is started in its place, starts it, and stays until it has ended.
'use strict';

const { constants } = require('node:os');
// The caller may have left NODE_OPTIONS out of the environment, and here it is needed.
require('./for-node.cjs');
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const { command, args, files, options } = JSON.parse(decodeURIComponent(process.env.HARBOUR_DETACHED));
delete process.env.HARBOUR_DETACHED;
const stdio = ['inherit', 'inherit', 'inherit'];
for (const { number, file } of files) stdio[number] = fs.openSync(file, number ? 'a' : 'r');
const child = spawn(command, args, { ...options, stdio });
child.on('error', (error) => {
  // Its own error output may be the file, so it goes there.
  const text = `harbour: ${command} could not be started: ${error.message}\n`;
  if (typeof stdio[2] === 'number') fs.writeSync(stdio[2], text);
  else process.stderr.write(text);
  process.exit(error.code === 'ENOENT' ? 127 : 126);
});
child.on('exit', (code, signal) => process.exit(code ?? 128 + (constants.signals[signal] ?? 0)));

// A signal to this program is meant for the one it stands for.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    try { process.kill(child.pid, signal); } catch { /* it has ended */ }
  });
}
