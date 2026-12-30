// Pages: harbour-os/desktop/telling.md ("Failures are named in words where they can be") and harbour-os/controls.md.

/** An error for whoever asked: `code` is one of those in Controls, and `message` helps with the next step. */
export const fail = (code, message, more) => Object.assign(new Error(message), { code, ...more });

/** @returns {string} a list for a sentence, such as "`a`, `b`" */
export const names = (all) => all.map((one) => `\`${one}\``).join(', ');

/** The first line of a command, short enough for a sentence. */
export function short(line) {
  const first = line.trim().split('\n')[0].trim();
  const more = first.length < line.trim().length;
  return first.length > 80 ? `${first.slice(0, 79)}…` : more ? `${first} …` : first;
}

/**
 * One sentence about why a program ended, or nothing if the exit code and its last lines have to do.
 * @param {number} code
 * @param {string} said the last lines it printed, without colour codes
 * @param {string} command what was started
 */
export function whyCrashed(code, said, command) {
  if (code === 127) {
    const missing = /command not found: (\S+)/.exec(said)?.[1] ?? /(?:^|[\s:])([^\s:]+): (?:command )?not found/m.exec(said)?.[1];
    return `There is no command called \`${missing ?? command}\`.`;
  }
  const port = /EADDRINUSE[^\n]*?:(\d+)\b/.exec(said)?.[1];
  if (port) return `Port ${port} is already in use.`;
  const missing = /Cannot find (module|package) '([^'\n]+)'/.exec(said);
  if (missing) {
    const [, , what] = missing;
    return /^[./]/.test(what) ? `The file \`${what}\` isn't there.` : `It needs the package \`${what}\`, which isn't installed.`;
  }
  const script = /Missing script: "([^"\n]+)"/.exec(said)?.[1];
  if (script) return `Its \`package.json\` has no script called \`${script}\`.`;
  if (/heap out of memory/.test(said)) return 'It ran out of memory.';
  return undefined;
}

/** What stands in the words of npm, git or our own fetching when something couldn't be fetched, and what that means. */
const NOT_FETCHED = [
  [/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|\bnetwork\b|'proxy' config|Could not resolve host|fetch failed|Failed to fetch|NetworkError/i, () => 'the server that has them couldn’t be reached'],
  [/ETARGET|\bnotarget\b|No matching version|package version that doesn/, () => 'a version that it needs isn’t there'],
  [/E404|\s404\s|not in this registry|tarball, folder|Repository not found/, () => 'something that it needs isn’t there any more'],
  [/ENOSPC|QuotaExceeded|no space left/i, () => 'there is no room for them'],
  [/EINTEGRITY|integrity checksum/, () => 'what arrived isn’t what was there before'],
  [/ENOMEM|heap out of memory/, () => 'it ran out of memory'],
  [/can only install.{0,40}package(-lock)?\.json|are in sync/, () => 'its `package.json` and `package-lock.json` don’t agree'],
  [/(?:answered (?:with )?|\bE)([45]\d\d)\b/, ([, status]) => `the server answered with error ${status}`],
];

/**
 * One sentence about why something couldn't be fetched again. Files says it with the last lines that npm or git printed,
 * which are no help to most people.
 * @param {string} message what Files failed with
 * @param {boolean} [code] it was an app's code that was being fetched, and not only packages
 */
export function whyNotFetched(message, code = false) {
  const gone = /^The version of .+? is gone, so it wasn't fetched\./.exec(message)?.[0];
  if (gone) return gone;
  // An app's code brings its packages with it, and either of the two can be what failed.
  const app = !message.startsWith('The packages of ') && (code || message.startsWith('It couldn\'t be fetched'));
  const what = app ? 'It couldn’t be fetched again' : 'Its packages couldn’t be fetched again';
  // The folder's name is the person's, and says nothing about what happened.
  const said = message.replace(/^(The packages of .+? couldn't be fetched\.|It couldn't be fetched[.:])/, '');
  for (const [sign, why] of NOT_FETCHED) {
    const found = sign.exec(said);
    if (found) return `${what}, because ${app ? why(found).replace(/\bthem\b/, 'it') : why(found)}.`;
  }
  const status = /(?:npm|git|node) ended with (\d+)/.exec(said)?.[1];
  return `${what}, because fetching ${app ? 'it' : 'them'} ended with ${status ? `code ${status}` : 'an error'}.`;
}

/** How long ago something was, in words. */
export function ago(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const say = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  if (seconds < 60) return say(seconds, 'second');
  if (seconds < 3600) return say(Math.round(seconds / 60), 'minute');
  if (seconds < 86400) return say(Math.round(seconds / 3600), 'hour');
  return say(Math.round(seconds / 86400), 'day');
}
