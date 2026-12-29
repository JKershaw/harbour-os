// Built from canon/parts.md, "How they meet": every part is made, then every part begins, and then the desktop starts.
import * as records from '../records/index.js';
import * as controls from '../controls/index.js';
import * as permissions from '../permissions/index.js';
import * as desktop from '../desktop/index.js';
import * as runtime from '../runtime/index.js';
import * as programs from '../programs/index.js';
import * as files from '../files/index.js';
import * as apps from '../apps/index.js';
import * as stack from '../stack/index.js';
import * as settings from '../settings/index.js';
import * as assistant from '../assistant/index.js';
import * as outside from '../outside/index.js';
import * as starting from './index.js';
import { showFailure } from './screen.js';
import { describeFailure, checkBrowser } from './failure.js';

const parts = { records, controls, permissions, desktop, runtime, programs, files, apps, stack, settings, assistant, outside, starting };

async function main() {
  window.harbourRunning = true;
  // Before any part is made: a part may already need what this browser, or this address, doesn't have.
  const trouble = await checkBrowser(window);
  if (trouble) return showFailure(document, describeFailure({ phase: trouble }));
  const os = {};
  for (const [name, part] of Object.entries(parts)) os[name] = part.create(os);
  // Called in order, and waited for together, so that none can hold another one up.
  await Promise.all(Object.keys(parts).map((name) => os[name].begin?.()));
  // `harbour.do` in the page, if Controls hasn't put it there.
  window.harbour ??= {
    do: (name, input) => os.controls.do(name, input),
    get actions() {
      return os.controls.actions;
    },
  };
  await os.starting.launch();
}

main().catch((error) => {
  console.error(error);
  showFailure(document, describeFailure({ phase: 'page', error }));
});
