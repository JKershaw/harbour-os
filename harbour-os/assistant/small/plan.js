// Built from canon/harbour-os/controls/assistant/small.md, the table under "Choosing", and "Code says it where there is
// nothing to read": what is done for a line of the AI's, and what code says when it has been done.
import { SCREENS } from './instructions.js';
import { bare, isAddress } from './read.js';

const HOME = '/home/me';
export const path = (name) => {
  const s = name.replace(/^~(?=\/|$)/, HOME);
  return s.startsWith('/') ? s : `${HOME}/${s.replace(/^\.\//, '')}`;
};
export const short = (full) => full.startsWith(`${HOME}/`) ? full.slice(HOME.length + 1) : full;
const quoted = (s) => `'${s.replaceAll("'", "'\\''")}'`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const run = (command) => ({ action: 'run', input: { command, seconds: 20 } });
const no = (wrong) => ({ wrong: `${wrong} Nothing was done.` });

/** The two sides of `FILE | NEW`. `->` is as good as `|`. */
export function sides(value) {
  const found = /\||->/.exec(value);
  return found ? [bare(value.slice(0, found.index)), bare(value.slice(found.index + found[0].length))] : [bare(value), null];
}

/**
 * `{ action, input, line, … }`, or `{ wrong }`. `looks` is a file that mustn't be there yet, `reads` says that the AI
 * is asked what came of it, `done(answer)` is code's sentence otherwise. With `text` and no file, a name is still to be found.
 */
export function plan(name, value, apps) {
  const whole = bare(value);
  const line = `${name}: ${value}`;
  const need = (what) => no(`The AI didn’t say ${what}.`);
  if (!whole) return need('what');
  switch (name) {
    case 'open': {
      const app = apps.find((a) => a.toLowerCase() === whole.toLowerCase());
      const screen = !app && SCREENS.find((s) => s === whole.toLowerCase());
      return { line, action: 'open', input: screen ? { screen } : { app: app ?? whole },
        done: (a) => `Opened ${capital(screen || app || whole)}${a.program === null && !screen ? ' in the Store, where it needs a setting' : ''}.` };
    }
    case 'colours': {
      const look = /\b(dark|light|system)\b/i.exec(whole)?.[1].toLowerCase();
      if (!look) return no(`There are no colours called “${whole}”.`);
      return { line, action: 'change', input: { look }, done: () => look === 'system' ? 'The colours follow the computer now.' : `It is ${look} now.` };
    }
    case 'folder': {
      const at = path(whole);
      return { line, ...run(`mkdir -p ${quoted(at)}`), done: () => `Made the folder ${short(at)}.` };
    }
    case 'copy':
    case 'rename': {
      const [first, second] = sides(value);
      if (!first || !second) return need('both names');
      const from = path(first);
      let to = path(second);
      if (to.endsWith('/')) to += from.replace(/\/+$/, '').split('/').at(-1);
      return { line, ...run(`${name === 'copy' ? 'cp -r' : 'mv'} ${quoted(from)} ${quoted(to)}`), looks: to,
        done: () => `${name === 'copy' ? 'Copied' : 'Renamed'} ${short(from)} to ${short(to)}.` };
    }
    case 'delete': {
      const at = path(whole);
      return { line, action: 'delete_file', input: { path: at }, done: () => `Moved ${short(at)} to the bin.` };
    }
    case 'write': {
      const [first, second] = sides(value);
      const text = second ?? first;
      const file = second === null ? null : first && path(first);
      return { line, action: 'write_file', input: { path: file || null, text }, looks: file || null, done: (a, input) => `Wrote ${short(input.path)}.` };
    }
    case 'read':
      return { line, action: 'read_file', input: { path: path(whole) }, reads: true };
    case 'run':
      return { line, ...run(whole), reads: true };
    case 'install': {
      const source = /^(npm|github|file|built-in):|^https?:/i.test(whole) ? whole.replace(/^(npm|github|file|built-in):\s+/i, '$1:') : `npm:${whole}`;
      return { line, action: 'install', input: { source }, done: () => `Installed ${source.replace(/^npm:/, '')}.` };
    }
    case 'look up':
      return { line, action: 'look_up', input: { words: whole }, reads: true };
    case 'fetch': {
      if (!isAddress(whole)) return no(`“${whole}” is no address that starts with http.`);
      return { line, ...run(`curl -sL ${quoted(whole)}`), reads: true, page: true };
    }
    default:
      return no('There is no such action.');
  }
}
