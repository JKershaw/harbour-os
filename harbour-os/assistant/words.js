// Built from canon/harbour-os/controls/assistant.md: one line for each action, in the words that are on the screen.

const short = (text, max = 48) => {
  const line = String(text ?? '').trim().split('\n');
  return line[0].length > max || line.length > 1 ? `${line[0].slice(0, max)}…` : line[0];
};
const quote = (text, max) => `“${short(text, max)}”`;
const path = (p) => {
  const s = String(p ?? '').replace(/\/+$/, '');
  return s === '/home/me' || s === '~' ? 'the home folder' : s.replace(/^(\/home\/me|~)\//, '') || 'a file';
};
const source = (s) => String(s ?? 'an app').replace(/^(npm|github|file):/, '').replace(/^\/home\/me\//, '').replace(/^https?:\/\/\S+\/(?=[^/]+\.tgz$)/i, '') || 'an app';

export const SCREENS = { files: 'Files', store: 'Store', settings: 'Settings', activity: 'Activity', welcome: 'Welcome', assistant: 'Assistant' };

/** `[doing, done, could not]` for an action. `names` gives what things are called on the screen. */
function forms(name, input, answer, names) {
  const window = () => names.window(input.window) || 'a window';
  const program = () => names.program(input.program) || 'a program';
  const app = () => names.app(input.app) || 'an app';
  const three = (doing, done, verb) => [doing, done, `Couldn’t ${verb}`];
  switch (name) {
    case 'about': return three('Reading about this computer', 'Read about this computer', 'read about this computer');
    case 'look_up': {
      const what = quote(input.words);
      return [`Looking up ${what} on Wikipedia`, `Looked up ${answer?.title ?? what} on Wikipedia`, `Couldn’t look up ${what} on Wikipedia`];
    }
    case 'status': return three('Checking how things are', 'Checked how things are', 'check how things are');
    case 'list': {
      if (input.what === 'ais') return three('Checking which AIs there are', 'Checked which AIs there are', 'check which AIs there are');
      if (input.what === 'activity') return three('Reading Activity', 'Read Activity', 'read Activity');
      const what = `the ${input.what ?? 'things'}`;
      return three(`Listing ${what}`, `Listed ${what}`, `list ${what}`);
    }
    case 'look': {
      const what = input.window ? window() : 'the desktop';
      return three(`Looking at ${what}`, `Looked at ${what}`, `look at ${what}`);
    }
    case 'find': if (input.window) {
      const sought = `${window()} for ${quote(input.words)}`;
      return three(`Searching ${sought}`, `Searched ${sought}`, `search ${sought}`);
    }
    return three(`Searching npm for ${quote(input.words)}`, `Searched npm for ${quote(input.words)}`, `search npm for ${quote(input.words)}`);
    case 'read_terminal': return three(`Reading what ${program()} printed`, `Read what ${program()} printed`, `read what ${program()} printed`);
    case 'read_file': return answer?.items
      ? three(`Looking in ${path(input.path)}`, `Looked in ${path(input.path)}`, `look in ${path(input.path)}`)
      : three(`Reading ${path(input.path)}`, `Read ${path(input.path)}`, `read ${path(input.path)}`);
    case 'wait': {
      const who = program();
      const what = input.for === 'page' ? `${who}’s page` : input.for === 'ended' ? `${who} to end` : `${quote(input.text, 30)} from ${who}`;
      let done = input.for === 'page' ? `${who}’s page is there` : input.for === 'ended' ? `${who} ended` : `Saw ${quote(input.text, 30)} from ${who}`;
      if (answer?.happened === false) done = `Waited for ${what}, which hasn’t happened`;
      if (answer?.program?.state === 'crashed') done = `Waited for ${what}, but it crashed`;
      return three(`Waiting for ${what}`, done, `wait for ${what}`);
    }
    case 'open': {
      const what = input.app ? app() : input.screen ? SCREENS[input.screen] ?? input.screen : input.port != null ? `the page on port ${input.port}` : 'something';
      const done = input.app && answer && answer.ok && answer.program === null ? `Opened ${what} in the Store, where it needs a setting` : `Opened ${what}`;
      return three(`Opening ${what}`, done, `open ${what}`);
    }
    case 'run': {
      const line = quote(input.command);
      let done = `Ran ${line}`;
      if (answer?.ended === false) done = `Started ${line}, which is still running`;
      else if (answer?.ended && answer.exit) done = `Ran ${line}, which failed (code ${answer.exit})`;
      else if (!input.seconds) done = `Started ${line}`;
      return three(`Running ${line}`, done, `run ${line}`);
    }
    case 'close': {
      if (input.finished) {
        const n = answer?.closed;
        const done = n === 0 ? 'Found no finished terminals to close' : n === 1 ? 'Closed 1 finished terminal' : `Closed ${n ?? 'the'} finished terminals`;
        return three('Closing finished terminals', done, 'close the finished terminals');
      }
      return three(`Closing ${window()}`, `Closed ${window()}`, `close ${window()}`);
    }
    case 'arrange': {
      if (input.tidy) return three('Putting the windows in order', 'Put the windows in order', 'put the windows in order');
      if (input.half) return three(`Moving ${window()} to the ${input.half} half`, `Moved ${window()} to the ${input.half} half`, `move ${window()} to the ${input.half} half`);
      const sized = input.width || input.height;
      const [doing, done, verb] = input.size === 'minimised' ? ['Minimising', 'Minimised', 'minimise']
        : input.size === 'maximised' ? ['Maximising', 'Maximised', 'maximise']
        : sized || input.size ? ['Resizing', 'Resized', 'resize']
        : input.x != null || input.y != null || input.side ? ['Moving', 'Moved', 'move']
        : ['Bringing forward', 'Brought forward', 'bring forward'];
      return three(`${doing} ${window()}`, `${done} ${window()}`, `${verb} ${window()}`);
    }
    case 'view': return input.all ? three('Showing all windows', 'Showed all windows', 'show all windows') : input.window ? three(`Bringing ${window()} into view`, `Brought ${window()} into view`, `bring ${window()} into view`) : three('Moving the view', 'Moved the view', 'move the view');
    case 'reload': return three(`Reloading ${window()}`, `Reloaded ${window()}`, `reload ${window()}`);
    case 'stop': return three(`Stopping ${program()}`, `Asked ${program()} to stop`, `stop ${program()}`);
    case 'start_again': return three(`Starting ${program()} again`, `Started ${program()} again`, `start ${program()} again`);
    case 'type': return three(`Typing ${quote(input.text, 32)} into ${program()}`, `Typed ${quote(input.text, 32)} into ${program()}`, `type into ${program()}`);
    case 'press': return three(`Pressing ${input.key} in ${window()}`, `Pressed ${input.key} in ${window()}`, `press ${input.key} in ${window()}`);
    case 'use': {
      const thing = names.handle(input.handle);
      const what = `${thing?.name ?? 'something'}${thing?.where ? ` in ${thing.where}` : ''}`;
      return input.text != null ? three(`Filling in ${what}`, `Filled in ${what}`, `fill in ${what}`) : three(`Pressing ${what}`, `Pressed ${what}`, `press ${what}`);
    }
    case 'write_file': return three(`Writing ${path(input.path)}`, `Wrote ${path(input.path)}`, `write ${path(input.path)}`);
    case 'delete_file': return three(`Moving ${path(input.path)} to the bin`, `Moved ${path(input.path)} to the bin`, `delete ${path(input.path)}`);
    case 'install': return three(`Installing ${source(input.source)}`, `Installed ${source(input.source)}`, `install ${source(input.source)}`);
    case 'uninstall': return three(`Uninstalling ${app()}`, `Uninstalled ${app()}`, `uninstall ${app()}`);
    case 'change': return input.look
      ? three(`Changing the look to ${input.look}`, `Changed the look to ${input.look}`, 'change the look')
      : three(`Changing the settings of ${app()}`, `Changed the settings of ${app()}`, `change the settings of ${app()}`);
    case 'answer': return three('Answering a question', 'Answered a question', 'answer a question: that is for you');
    default: return ['Trying something', 'Did something', 'Tried something that isn’t there'];
  }
}

/**
 * The line for an action. `asking` is true while a question on the desktop holds it up.
 * @returns {{ text: string, state: 'doing'|'done'|'failed'|'waiting' }}
 */
export function describe(name, input, answer, names, asking = false) {
  const [doing, done, failed] = forms(name, input ?? {}, answer, names);
  if (asking || answer?.code === 'waiting') return { text: `${doing}, waiting for you`, state: 'waiting' };
  if (!answer) return { text: doing, state: 'doing' };
  // What had started carries on, so nothing is claimed either way.
  if (answer.stopped) return { text: `${doing}, stopped before it answered`, state: 'waiting' };
  if (answer.code === 'timed_out') return { text: `${doing}, which is still going on`, state: 'waiting' };
  if (answer.ok === false) return { text: failed, state: 'failed' };
  const unhappy = answer.happened === false || (name === 'run' && answer.ended && answer.exit) || answer.program?.state === 'crashed';
  return { text: done, state: unhappy ? 'failed' : 'done' };
}
