// Built from canon/harbour-os/apps/works-here.md: the Store's page about what works here and what doesn't.

import { h } from './dom.js';
import { tried } from './tried.js';

const SAME = [
  'Programs written for Node run, with real processes, pipes, signals and exit codes. Node says that this is “linux” on “x64”, because many packages need to hear that.',
  'npm installs from the registry. git, bash, grep, curl and the other usual commands are there.',
  'A server on a port has its page in a window, and other programs here reach it at http://localhost:PORT.',
  'A program can start others, have them each in a window, and go on for as long as the tab is open.',
];
const NOT_SAME = [
  ['Machine code', 'doesn’t run: programs for one kind of computer, and .node files. Where a tool has a version for the browser as well, that one is used without anybody asking for it.'],
  ['localhost', 'in the browser’s address field is your own device and not this one. A link to localhost in a terminal opens the window here.'],
  ['Coming back from a sign-in', 'goes another way, with a code or an address to paste.'],
  ['Sites that refuse web pages', 'are reached through our server, or not at all.'],
  ['A window that a page wants to open', 'is a new browser tab if it leads away, and stays here if it is a port of this computer, in the same window if it is the same program’s.'],
  ['Downloads', 'go from the app’s page to the desktop, which hands them to your browser and says so. An app’s page in the Store can send them into a folder here instead.'],
  ['When the tab closes', 'every program ends, and nothing runs meanwhile. With the next visit apps and servers come back. What was typed in Terminal doesn’t, and neither do jobs that a program opened.'],
  ['There are no', 'other users, no Docker, no raw connections to the internet, and no port that somebody outside could reach.'],
];
const COLUMNS = [['starts', 'Starts'], ['does', 'Does its job'], ['signs_in', 'Sign in'], ['returns', 'Comes back']];

const mark = (value) => (value === true ? h('td.apps-yes', { 'aria-label': 'yes' }, '✓') : value === false ? h('td.apps-no', { 'aria-label': 'no' }, '✗') : h('td.muted', {}, 'not tried'));

/** @returns {() => void} ends it */
export function drawWorksHere({ go }, root) {
  const cant = tried.filter((one) => one.why || one.instead || one.starts === false);
  root.append(h('div.apps-page.apps-works', {},
    h('button.apps-link.apps-back', { type: 'button', onclick: () => go() }, '‹ All apps'),
    h('h1', {}, 'What works here'),
    h('p', {}, 'What is as on any computer, what isn’t, and which real programs we have tried. It isn’t complete. It is to know, and to say it early.'),
    h('h2', {}, 'As on any computer'),
    h('ul', {}, SAME.map((line) => h('li', {}, line))),
    h('h2', {}, 'Not as on other computers'),
    h('ul', {}, NOT_SAME.map(([name, line]) => h('li', {}, h('strong', {}, name), ` ${line}`))),
    h('h2', {}, 'What has been tried'),
    h('p.muted', {}, '“Not tried” means that nobody has seen it here, not that it fails.'),
    h('div.apps-table', {}, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Version'), COLUMNS.map(([, title]) => h('th', {}, title)))),
      h('tbody', {}, tried.map((one) => h('tr', {}, h('th', { scope: 'row' }, one.name), h('td', {}, one.version ?? ''), COLUMNS.map(([key]) => mark(one[key]))))))),
    h('h2', {}, 'What can’t run here'),
    h('ul', {}, cant.map((one) => h('li', {}, h('strong', {}, one.name), one.why && ` ${one.why}`, one.instead && ` Instead: ${one.instead}`))),
    h('h3', {}, 'With a computer connected to Harbour'),
    h('p', {}, 'If you have a computer connected to Harbour, you can give it a job from here. Open Harbour, write the job there and choose that computer for it. Nothing is sent until you do that yourself.')));
  return () => {};
}
