// Pages: harbour-os/programs.md, "Starting", and harbour-os/commands.md, "What the desktop does for them". What a
// program is started with.

export const HOME = '/home/me';
const OURS = `${HOME}/.harbour-os`;
/** Where `npm install -g` puts things. Its own folder can't be written to. */
export const GLOBAL = `${HOME}/.npm-global`;

/** A full path. `~` is the home folder, and so is what a relative one starts from. */
export function fullPath(path, from = HOME) {
  if (path === '~') return HOME;
  const full = path.startsWith('~/') ? `${HOME}/${path.slice(2)}` : path.startsWith('/') ? path : `${from}/${path}`;
  const parts = [];
  for (const part of full.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return `/${parts.join('/')}`;
}

/**
 * What the runtime is asked to run.
 * @param {object} app its record
 * @param {{ args?: string[], folder?: string, line?: string }} wish
 * @param {Record<string, string>} settings what Permissions gives
 * @param {number} port
 */
export function whatToRun(app, { args = [], folder, line }, settings, port) {
  const own = app.start.command === 'shell' ? HOME : `${HOME}/apps/${app.id}`;
  // The app's own commands come last, so that they can never change what `grep` or `node` does.
  const path = [`${OURS}/bin`, '/usr/local/bin', '/usr/bin', '/bin', `${GLOBAL}/bin`];
  if (own !== HOME) path.push(`${own}/node_modules/.bin`);
  // What the installed apps bring, for every program. It is last (commands.md).
  path.push(`${OURS}/apps`);
  const given = (values) => Object.fromEntries(Object.entries(values ?? {}).filter(([, value]) => value !== undefined && value !== null).map(([name, value]) => [name, String(value)]));
  const env = {
    // What its programs always get, then what the person set, which counts for more. Ours come last.
    ...given(app.start.env),
    ...given(settings),
    PORT: String(port),
    HOME,
    PATH: path.join(':'),
    NPM_CONFIG_PREFIX: GLOBAL,
    // Without it npm looks for the runtime's settings in the wrong home, and can take the tab down.
    NPM_CONFIG_GLOBALCONFIG: '/home/.npmrc',
  };
  const where = fullPath(folder ?? app.start.folder ?? own, own);
  // As an argument the line would lose its backslashes on the way.
  if (line !== undefined) return { command: 'node', args: [`${OURS}/lib/run-line.cjs`], folder: where, env: { ...env, HARBOUR_LINE: encodeURIComponent(line) } };
  return { command: app.start.command, args: [...(app.start.args ?? []), ...(app.extraArgs ?? []), ...args], folder: where, env };
}
