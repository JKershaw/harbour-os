// Puts Files and the stand-ins together, in the order of canon/parts.md.

import { create } from '/files/index.js';
import { createRecords, createDesktop, createControls, createPrograms, createPermissions } from './others.js';

const os = window.os = {};
os.files = create(os); // first, as it may be
os.records = createRecords();
os.controls = createControls();
os.desktop = createDesktop();
os.permissions = createPermissions();
os.programs = createPrograms(os);
os.assistant = { async removeSmall() { os.smallGone = true; } };
os.runtime = (await import('./memory.js')).createMemory();
const theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
document.documentElement.dataset.look = theme;
const mark = document.querySelector('.mark');
const show = () => { const s = os.files.state(); mark.textContent = s.progress ? `saving, ${Math.round(s.progress.done / 1e6)} of ${Math.round(s.progress.total / 1e6)} MB` : s.saved + (s.why ? `: ${s.why}` : ''); };
window.states = [];
os.files.on((state) => { show(); window.states.push(state.saved); });
os.files.begin();

window.boot = (async () => {
  await os.files.lock();
  await os.runtime.start({ name: 'me', onStage() {} });
  await os.files.loadFiles();
  window.came = await os.files.loadRecords();
  if (!os.records.get('apps', 'hello')) os.records.add('apps', { id: 'hello', name: 'Hello', settings: {}, allowed: [] });
  await os.programs.bringBack({ start: !window.came.strange });
  await os.files.startSaving();
  show();
  window.booted = true;
})().catch((error) => { window.failed = error.message; mark.textContent = `failed: ${error.message}`; });
