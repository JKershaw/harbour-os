// Built from canon/harbour-os/things.md: a few questions about the records that several files here ask.

export const sleep = (ms, signal) => new Promise((go) => {
  if (signal?.aborted) { go(); return; }
  const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); go(); };
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', done);
});

/** With a full stop, if it has none. */
export const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

export const hasEnded = (program) => ['stopped', 'crashed'].includes(program.state);

/** The program a window belongs to, or undefined for a screen. */
export const programOf = (os, window) => (window.shows.program ? os.records.get('programs', window.shows.program) : undefined);

/** Whether the page is what one sees: always in an extra page's window, and in a main one when it is turned that way. */
export const showsPage = (window, frame) => Boolean(window.shows.port) || Boolean(frame && window.side === 'page');

/** The window in front, or undefined. */
export const frontOf = (windows) => windows.filter((one) => one.size !== 'minimised').reduce((best, one) => (!best || one.layer > best.layer ? one : best), undefined);

/** Records can't be changed, and answers are for anybody. So an answer is a copy, with every text gone through `fn`. */
export function copyWith(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((one) => copyWith(one, fn));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined && typeof one !== 'function').map(([key, one]) => [key, copyWith(one, fn)]));
  return value;
}

/**
 * Cuts a long text between two words, never inside one. A key is one word, and half of a key that becomes known later
 * can't be found any more, so it would stay readable for ever.
 */
export function cutBetweenWords(text, most) {
  if (text.length <= most) return text;
  const head = text.slice(0, most - 2);
  let kept = (/\s/.test(text[most - 2]) ? head : head.replace(/\S+$/, '')).trimEnd();
  // What ends at a line break may be the first half of a word that went on in the next line.
  while (/[\n⏎]$/.test(kept)) kept = kept.replace(/\S*\s*[\n⏎]$/, '').trimEnd();
  return `${kept} …`.trimStart();
}
