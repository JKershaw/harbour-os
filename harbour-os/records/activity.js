// Built from canon/harbour-os/desktop/telling.md, "Activity", and canon/parts.md, "records".

export const TYPES = ['program', 'site', 'page', 'file', 'install', 'question', 'action'];
export const NEWEST = 500; // lines that are kept
const LONGEST = 2000; // characters of one line, so that a page that logs a whole file doesn't fill the workspace

/** A line's text. Secrets are covered before it is cut, so that no half of one is left over. */
export function lineText(text, hide) {
  const all = String(hide(String(text ?? '')));
  return all.length > LONGEST ? `${all.slice(0, LONGEST - 1)}…` : all;
}

/**
 * The line that this one repeats, if it is an error that has come before: inside a page, or a request that got no
 * answer. The same words from the same app about the same site. Which run of the app it was makes no difference.
 * Other things that happen twice are two lines.
 */
export function repeated(lines, line) {
  if (line.type !== 'page' && line.type !== 'site') return undefined;
  return lines.find((old) => old.type === line.type && old.text === line.text && old.app === line.app && old.site === line.site);
}
