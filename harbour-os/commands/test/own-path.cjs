// Page: harbour-os/commands.md: the tests give PATH a value of their own, so that no program that happens to be on this
// computer changes what comes out. Every test file loads this before anything else. It holds node and what comes with
// it, and the system's own two folders, which is where the real commands that ours are compared with are.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const own = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-path-'));
process.on('exit', () => fs.rmSync(own, { recursive: true, force: true }));
for (const name of ['node', 'npm', 'npx']) {
  const at = name === 'node' ? process.execPath : path.join(path.dirname(process.execPath), name);
  if (fs.existsSync(at)) fs.symlinkSync(fs.realpathSync(at), path.join(own, name));
}
process.env.PATH = `${own}:/usr/bin:/bin`;
module.exports = process.env.PATH;
