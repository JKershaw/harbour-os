// Built from harbour-os/commands/desktop.md, "At the start": what every program gets, once the commands are there.

/** Whether the commands are in place. What is loaded into every program goes in last, so then the rest is there too. */
export async function inPlace(files, home) {
  const entries = await files.list(`${home}/.harbour-os/lib`).catch(() => []);
  return entries.some(({ name }) => name === 'for-node.cjs');
}

/** The environment of a program: what was asked for, and the commands first in its `PATH`. */
export function own(home, env = {}, there = false) {
  const screen = { DISPLAY: ':0', ...env };
  if (!there) return { ...screen, HOME: home };
  const ours = `${home}/.harbour-os`;
  // Ours go first, and the apps' commands last, so that they can never change what `grep` or `node` does.
  const path = (env.PATH ?? '/usr/local/bin:/usr/bin:/bin').split(':').filter((folder) => folder !== `${ours}/bin` && folder !== `${ours}/apps`);
  const load = `--require ${ours}/lib/for-node.cjs`;
  const more = (env.NODE_OPTIONS ?? '').replace(load, '').trim();
  return {
    ...screen,
    HOME: home,
    PATH: [`${ours}/bin`, ...path, `${ours}/apps`].join(':'),
    SHELL: `${ours}/bin/bash`,
    NODE_OPTIONS: more ? `${load} ${more}` : load,
  };
}
