// Built from canon/harbour-os/desktop/telling.md, "Activity": one line for what an AI, a script or the person has done.

import { cutBetweenWords } from './small.js';

const cut = (text) => cutBetweenWords(String(text).trim().replace(/\s*\n\s*/g, ' ⏎ '), 100);
const LOOKS = { light: 'light', dark: 'dark', system: 'the same as the computer' };

/** What each did, and what it is called when it didn't work. `is` has the names of what it was about. */
const WORDS = {
  open: (i, is) => ['Opened', 'open', i.port ? `the page on port ${i.port}` : is.name],
  run: (i) => ['Ran', 'run', cut(i.command)],
  close: (i, is) => (i.finished ? ['Closed', 'close', 'the windows whose programs had ended'] : ['Closed', 'close', is.name]),
  arrange: (i, is) => (i.tidy ? ['Put', 'put', 'the windows in order']
    : i.half ? ['Moved', 'move', `${is.name} to the ${i.half} half`]
    : i.size === 'minimised' ? ['Minimised', 'minimise', is.name]
    : i.size === 'maximised' ? ['Maximised', 'maximise', is.name]
    : i.side ? ['Turned over', 'turn over', `${is.name}, to its ${i.side}`]
    : ['x', 'y', 'width', 'height', 'size'].some((key) => key in i) ? ['Moved', 'move', is.name]
    : ['Brought', 'bring', `${is.name} to the front`]),
  view: (i, is) => (i.all ? ['Showed', 'show', 'all windows'] : i.window ? ['Brought', 'bring', `${is.name} into view`] : ['Moved', 'move', 'the view']),
  reload: (i, is) => ['Loaded', 'load', `the page of ${is.name} again`],
  stop: (i, is) => ['Stopped', 'stop', is.name],
  start_again: (i, is) => ['Started', 'start', `${is.name} again`],
  type: (i, is) => ['Typed', 'type', `“${cut(i.text)}” in ${is.name}`],
  press: (i, is) => ['Pressed', 'press', `${i.key} in ${is.name}`],
  use: (i, is) => ('text' in i ? ['Filled in', 'fill in', is.name] : ['Pressed', 'press', is.name]),
  read_file: (i) => ['Read', 'read', i.path],
  write_file: (i) => ['Wrote', 'write', i.path],
  delete_file: (i) => ['Moved', 'move', `${i.path} to the bin`],
  install: (i, is) => ['Installed', 'install', i.source.startsWith('program:') ? `${is.name} as an app` : i.source.replace(/^npm:/, '')],
  uninstall: (i, is) => ['Uninstalled', 'uninstall', is.name],
  change: (i, is) => (i.look ? ['Made', 'make', `the look ${LOOKS[i.look]}`] : ['Changed', 'change', `the settings of ${is.name}`]),
  answer: (i, is) => ['Answered', 'answer', `“${i.allow ? 'Allow' : 'Not now'}” to “${is.name}”`],
};

/** What the person does with their hands shows by itself. Programs, installs and answers are written down by those parts. */
const OF_THE_PERSON = ['write_file', 'delete_file', 'change'];

/** Whether Activity gets a line. Looking around isn't worth one, except at what is in a file. */
export const isTold = (action, from) => (from.by === 'person' ? OF_THE_PERSON.includes(action.name) : action.changes || action.name === 'read_file');

export function say(name, input, is, answer) {
  const [did, todo, what] = WORDS[name](input, is);
  if (answer.ok) return `${name === 'stop' && answer.state === 'stopping' ? 'Asked to stop' : did} ${what}`;
  if (name === 'install' && answer.code === 'waiting') return `Installing ${what}, waiting for you`;
  if (name === 'install' && answer.code === 'timed_out') return `Installing ${what}, which takes a while`;
  return `Couldn't ${todo} ${what}: ${answer.message}`;
}
