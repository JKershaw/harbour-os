// Built from canon/harbour-os/controls/assistant/small.md, "It is strict about what is done".
import { NAMES } from './read.js';

const SCREENS = ['files', 'store', 'settings', 'activity'];
const LOOKS = ['light', 'dark', 'system'];
const there = (v) => typeof v === 'string' && v.trim() !== '';
const home = (path) => path.trim().replace(/^~(?=\/|$)/, '/home/me');

/** `{ input }`, cleaned, or `{ wrong }`, a sentence, for an action and what it was given. */
export function fit(name, given, apps) {
  const input = given && typeof given === 'object' && !Array.isArray(given) ? given : {};
  const no = (wrong) => ({ wrong: `${wrong} The actions are: ${NAMES.join(', ')}.` });
  switch (name) {
    case 'open': {
      if (there(input.app) && input.screen == null) {
        const app = input.app.trim();
        return apps.includes(app) ? { input: { app } } : no(`There is no app called \`${app}\`. There are: ${apps.join(', ')}.`);
      }
      if (there(input.screen) && input.app == null) {
        const screen = input.screen.trim().toLowerCase();
        return SCREENS.includes(screen) ? { input: { screen } } : no(`There is no screen called \`${screen}\`. There are: ${SCREENS.join(', ')}.`);
      }
      return no('`open` needs either an `app` or a `screen`.');
    }
    case 'run':
      return there(input.command) ? { input: { command: input.command, seconds: 20 } } : no('`run` needs a `command`.');
    case 'install': {
      const source = there(input.source) ? input.source.trim().replace(/^(npm|github|file):\s+/, '$1:') : '';
      return /^(npm|github|file):\S+$|^https?:\/\/\S+\.tgz$/i.test(source) ? { input: { source } } : no('`install` needs a `source` such as npm:json-server.');
    }
    case 'write_file':
      return there(input.path) && typeof input.text === 'string' ? { input: { path: home(input.path), text: input.text } } : no('`write_file` needs a `path` and a `text`.');
    case 'read_file':
      return there(input.path) ? { input: { path: home(input.path) } } : no('`read_file` needs a `path`.');
    case 'change': {
      const look = there(input.look) ? input.look.trim().toLowerCase() : '';
      return LOOKS.includes(look) ? { input: { look } } : no('`change` needs a `look`: light, dark or system.');
    }
    case 'close':
      return input.finished === true || input.finished === 'true' ? { input: { finished: true } } : no('`close` takes only `finished`, which has to be true.');
    case 'say':
      return typeof input.text === 'string' ? { input: { text: input.text } } : no('`say` needs a `text`.');
    default:
      return no(`There is no action called \`${name}\`.`);
  }
}
