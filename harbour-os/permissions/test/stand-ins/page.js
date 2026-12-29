// A terminal in the real runtime, with the finished commands in it and our `env` for its environment.
// Stands in for Starting and Programs. Not part of the build.
import { start } from '/real-runtime.js';
import { standIns } from './os.js';

const runtime = await start();
const bin = '/home/me/.harbour-os/bin';

const { os } = standIns({ runtime });
os.records.add('apps', { id: 'terminal', name: 'Terminal', allowed: [] });

const programs = new Map();
/** Runs a line as the action `run` would, in a terminal of its own. */
async function run(id, line) {
  os.records.add('programs', { id, app: 'terminal', state: 'starting' });
  const env = await os.permissions.env('terminal', id);
  const process = await runtime.run({
    command: 'node',
    args: ['/home/me/.harbour-os/lib/run-line.cjs'],
    folder: '/home/me',
    size: { cols: 100, rows: 30 },
    env: {
      ...env,
      HOME: '/home/me',
      PATH: `${bin}:/bin:/usr/bin:/usr/local/bin`,
      SHELL: `${bin}/bash`,
      NODE_OPTIONS: '--require /home/me/.harbour-os/lib/for-node.cjs',
      HARBOUR_LINE: encodeURIComponent(line),
    },
  });
  os.records.change('programs', id, { state: 'running' });
  const program = { process, output: '', code: null, writer: process };
  programs.set(id, program);
  process.onOutput((text) => { program.output += text; });
  process.ended.then(({ code }) => {
    program.code = code;
    os.records.change('programs', id, { state: 'stopped' });
  });
}

window.harbour = {
  os,
  run,
  program: (id) => ({ output: programs.get(id).output, code: programs.get(id).code }),
  type: (id, text) => programs.get(id).writer.write(text),
  kill: (id) => programs.get(id).process.ask(),
  files: (path) => runtime.files.list(path).then((all) => all.map((entry) => entry.name), () => []),
};
window.ready = true;
