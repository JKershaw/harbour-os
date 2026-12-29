// Built from canon/harbour-os/apps/works-here.md, "What has been tried", and apps/store.md, "Before installing":
// what tried.json holds, in words.

import tried from './tried.json' with { type: 'json' };
import { readSource } from './source.js';

export { tried };

export const NOBODY = 'Nobody has tried this here yet.';
const WHAT = [
  ['starts', 'it starts', 'it doesn’t start'],
  ['does', 'does its job', 'doesn’t do its job'],
  ['signs_in', 'signs in', 'can’t sign in'],
  ['returns', 'comes back after a reload', 'doesn’t come back after a reload'],
];

const keyOf = (source) => (!source || source.startsWith('built-in:') ? source : readSource(source).key);

/**
 * The entry for a source. Two can be about one package, such as our Claude Code and the newest one: a source with a version
 * gets the one that names it, and one without gets the one without.
 */
export function triedFor(source, list = tried) {
  if (!source) return undefined;
  const same = list.filter((one) => one.source && keyOf(one.source) === keyOf(source));
  return same.find((one) => one.source === source) ?? same.find((one) => !/^npm:.+@\d/.test(one.source)) ?? same[0];
}

const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "Tried on 27 December, version 2.1.112: it starts, does its job, signs in, and comes back after a reload.", or null. */
export function triedSentence(entry) {
  const said = WHAT.filter(([name]) => typeof entry?.[name] === 'boolean').map(([name, yes, no]) => (entry[name] ? yes : no));
  if (!said.length) return null;
  if (!said[0].startsWith('it ')) said[0] = `it ${said[0]}`;
  const when = entry.when ?? entry.by_hand;
  const all = said.length < 3 ? said.join(' and ') : `${said.slice(0, -1).join(', ')}, and ${said.at(-1)}`;
  return `Tried${when ? ` on ${day(when)}` : ''}${entry.version ? `, version ${entry.version}` : ''}: ${all}.`;
}

/** What to say after the reason why something can't run here. */
export function insteadOf(name, list = tried) {
  const instead = triedFor(`npm:${name}`, list)?.instead;
  return instead ? ` What works here instead: ${instead}` : '';
}
