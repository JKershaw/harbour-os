// Built from canon/harbour-os/settings.md and canon/packs/plain-words.md: how numbers, times and names are said.

export function size(bytes) {
  if (!Number.isFinite(bytes)) return 'an unknown amount';
  if (bytes < 1000) return `${Math.round(bytes)} bytes`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 9.95 ? value.toFixed(1).replace(/\.0$/, '') : Math.round(value)} ${units[unit]}`;
}

/** The first four and the last four characters. A short secret would be given away by those, so it is all dots. */
export function dots(secret) {
  const text = String(secret ?? '');
  return text.length < 12 ? '••••••••' : `${text.slice(0, 4)}••••••••${text.slice(-4)}`;
}

/** "today at 14:03", "yesterday", "5 days ago", "3 Mar 2026". */
export function when(time, now = Date.now()) {
  const date = new Date(time ?? NaN);
  if (Number.isNaN(date.getTime())) return '';
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(new Date(now)) - day(date)) / 864e5);
  if (days <= 0) return `today at ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** How large a workspace is, now and at the last save, and when that was, from `files.state()`. */
export function sizes(name, { bytes, savedBytes, at } = {}, now = Date.now()) {
  const current = Number.isFinite(bytes) ? `“${name}” is ${size(bytes)} now.` : `How large “${name}” is now isn’t known.`;
  const time = when(at, now);
  if (Number.isFinite(savedBytes)) return `${current} It was ${size(savedBytes)} when it was last saved${time ? `, ${time}` : ''}.`;
  return `${current} ${time ? `It was last saved ${time}, but how large it was then isn’t known.` : 'When it was last saved isn’t known.'}`;
}

/** Whether everything in it is saved, from `files.state()`. What was typed and not saved counts too. */
export function savedness({ saved, typed } = {}) {
  const files = typed?.length ? `what was typed into ${count(typed.length, 'file')}` : '';
  if (saved === 'saved') return files ? `Not everything in it is saved: ${files} isn’t.` : 'Everything in it is saved.';
  const why = {
    saving: 'Not everything in it is saved yet: it is being saved now.',
    'without packages': 'Not everything in it is saved: packages that can be fetched again were left out.',
    'not saved': 'Not everything in it is saved.',
  }[saved];
  if (!why) return 'Whether everything in it is saved isn’t known.';
  return files ? `${why} Also unsaved: ${files}.` : why;
}

export const count = (n, word) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;

export function listed(names) {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What a workspace holds, from an entry of `workspaces.list()`. `nameOf` turns an app's id into its name. */
export function contents(workspace, nameOf = (id) => id) {
  const { files, apps } = workspace ?? {};
  const parts = [];
  if (Number.isFinite(files)) parts.push(count(files, 'file'));
  if (Array.isArray(apps)) {
    const names = apps.map((app) => (typeof app === 'string' ? nameOf(app) : app?.name ?? app?.id)).filter(Boolean);
    parts.push(names.length ? `the ${names.length === 1 ? 'app' : 'apps'} ${listed(names)}` : 'no apps');
  } else if (Number.isFinite(apps)) parts.push(count(apps, 'app'));
  return parts.join(', and ');
}

/** Why a workspace can't be called this, or '' when it can. */
export function nameProblem(name, workspaces, own) {
  const wanted = name.trim();
  if (!wanted) return 'Give it a name.';
  if (wanted.length > 60) return 'Keep the name to 60 characters.';
  const taken = workspaces.some((one) => one.id !== own && one.name.trim().toLowerCase() === wanted.toLowerCase());
  return taken ? `There is already a workspace called “${wanted}”.` : '';
}

/** What `download` and `bringBack` say about how far they are, as a sentence and, if known, a fraction. */
export function progress(stage, done, total) {
  if (stage && typeof stage === 'object') {
    ({ done = done, total = total } = stage);
    stage = stage.text ?? stage.stage ?? stage.message ?? '';
  }
  const known = Number.isFinite(done) && Number.isFinite(total) && total > 0;
  const text = String(stage ?? '');
  return {
    text: known && !/\d/.test(text) ? `${text} ${done.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')}`.trim() : text,
    part: known ? Math.min(1, done / total) : null,
  };
}

export const KINDS = { all: 'Everything', own: 'Only your own work' };

const names = (list) => (Array.isArray(list) ? list.map((one) => (typeof one === 'string' ? one : one?.name ?? one?.id)).filter(Boolean) : []);

/** What a copy holds, is without and needs, in sentences, from `whatIsIn` or `read` of Files. */
export function inCopy(what, kind) {
  const { files, bytes, apps, left, leftBytes, connect, keysIn } = what ?? {};
  const said = [];
  const held = [Number.isFinite(files) ? count(files, 'file') : null, Number.isFinite(bytes) ? size(bytes) : null].filter(Boolean);
  if (held.length) said.push(`Your files: ${held.join(', ')}.`);
  const many = Array.isArray(apps) ? apps.length : apps;
  if (many > 0) {
    const which = names(apps).length ? `: ${listed(names(apps))}` : '';
    const list = `list of ${count(many, 'app')}`;
    said.push(kind === 'own' ? `The ${list} with their versions, settings and data${which}.` : `The ${count(many, 'app')} with all that is theirs${which}.`);
  }
  if (kind === 'all') said.push('Also the windows, the programs that have one, and the chat with the Assistant.');
  const without = names(left);
  if (without.length || leftBytes > 0) {
    said.push(`Not in it: ${without.length ? `the packages of ${listed(without)}` : 'packages'}${leftBytes > 0 ? `, ${size(leftBytes)}` : ''}, which are fetched again.`);
  }
  if (names(connect).length) said.push(`To connect again: ${listed(names(connect))}.`);
  if (names(keysIn).length) said.push(`A key is written in ${listed(names(keysIn))}, and goes along.`);
  return said;
}

/** What `read` says of a file, before it is brought back. Its kind and day are said if Files tells them. */
export function copyOf(what) {
  const { kind, made, at } = what ?? {};
  const day = new Date(made ?? at ?? NaN);
  const first = [
    KINDS[kind] ? `It is a copy of ${kind === 'all' ? 'everything' : 'only your own work'}.` : null,
    Number.isNaN(day.getTime()) ? null : `It was made on ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
  ].filter(Boolean);
  return [...first, ...inCopy(what, kind)];
}

/** What "Accounts and keys" says when it lists nothing. GitHub's account is kept too, under its own heading. */
export const noOtherKey = (github) => (github === null ? 'No key is kept.' : 'Your GitHub account is kept, and stands under GitHub below. No other key is.');
