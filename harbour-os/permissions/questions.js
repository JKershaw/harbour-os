// Built from canon/harbour-os/permissions.md, desktop/telling.md and things.md ("A question's record").
//
// The questions that are waiting for the person. Desktop draws them from the records; the buttons come back here
// through the action `answer`. Nothing here remembers an answer for longer than it takes to give it to whoever asked.
import { failure } from './errors.js';

export const hasEnded = (program) => !program || ['stopping', 'stopped', 'crashed'].includes(program.state);

export function createQuestions(os, hide) {
  /** id -> what is needed to end it */
  const pending = new Map();
  /** id -> the answer that was given, so that giving it twice is harmless */
  const answered = new Map();
  let count = 0;

  const withdrawn = () => failure('ended', 'The question was taken back before anybody answered it.');

  /** Who it was, and nothing else of `from`: a record can't keep what it has to call, such as `onStop`. */
  const who = (from) => from && { by: from.by ?? 'script', ...(from.name !== undefined && { name: from.name }) };

  function log(entry, text) {
    os.records.log({ type: 'question', text: hide(text), app: entry.app, program: entry.program, from: who(entry.from) });
  }

  /** Takes a question off the screen. Gives its entry, once. */
  function close(id) {
    const entry = pending.get(id);
    if (!entry) return null;
    pending.delete(id);
    entry.signal?.removeEventListener('abort', entry.abort);
    entry.ticked = !!os.records.get('questions', id)?.ticked;
    os.records.remove('questions', id);
    return entry;
  }

  /** Ends a question with an answer that no button gave: its program ended, or it became pointless. */
  function settle(id, allow, why) {
    const entry = close(id);
    if (!entry) return;
    if (why) log(entry, `${why}: ${entry.text}`);
    entry.resolve({ allow, ticked: entry.ticked });
  }

  /**
   * @param {{ app: string, text: string, for?: string, box?: string, connect?: boolean }} question
   * @param {{ signal?: AbortSignal, github?: string, git?: { project: string, send: boolean }, personOnly?: () => boolean, onAnswer?: (allow: boolean, ticked: boolean) => void }} [options]
   *   `github`, `git`, `personOnly` and `onAnswer` are for this part only, and so is `connect` in the question
   */
  function ask({ app, text, for: program, box, connect }, { signal, github, git, personOnly, onAnswer } = {}) {
    if (signal?.aborted) return Promise.reject(withdrawn());
    const running = program === undefined || program === null ? undefined : os.records.get('programs', program);
    if (running && hasEnded(running)) return Promise.resolve({ allow: false, ticked: false });

    return new Promise((resolve, reject) => {
      // Random, so that an answer meant for a question from before a reload finds nothing.
      const id = `question-${++count}-${Math.random().toString(36).slice(2, 8)}`;
      const entry = { app, program: program ?? undefined, text: hide(text), box, github, git, personOnly, onAnswer, signal, resolve };
      entry.abort = () => {
        if (close(id)) reject(withdrawn());
      };
      pending.set(id, entry);
      signal?.addEventListener('abort', entry.abort, { once: true });
      os.records.add('questions', {
        id, app, text: entry.text,
        ...(entry.program !== undefined && { for: entry.program }),
        ...(box && { box: hide(box), ticked: false }),
        ...(connect && { connect: true }), // its first button is Connect GitHub
      });
      log(entry, `Asked: ${entry.text}`);
    });
  }

  /** The action `answer`. */
  function answer({ question, allow }, from) {
    if (typeof allow !== 'boolean') throw failure('bad_input', '`allow` is true or false.');
    const by = from?.by ?? 'script';
    const person = by === 'person';
    // The Assistant never may, whatever it says about itself.
    if (!person && (by === 'assistant' || from?.mayAnswer !== true)) {
      throw failure('not_allowed', 'Only the person can answer this. Ask them to answer it.');
    }
    const entry = pending.get(question);
    if (!entry) {
      if (answered.get(question) === allow) return {};
      if (answered.has(question)) throw failure('ended', `That question was already answered with ${answered.get(question) ? 'Allow' : 'Not now'}.`);
      const now = [...pending.keys()].map((id) => `\`${id}\``).join(', ');
      throw failure('not_found', `There is no question \`${question}\`. ${now ? `Waiting now: ${now}.` : 'Nothing is waiting for an answer.'}`);
    }
    if (!person && entry.app === from.name) {
      throw failure('not_allowed', 'This question is about you, so only the person can answer it. Ask them to.');
    }
    if (!person && allow && entry.personOnly?.()) {
      throw failure('not_allowed', 'A yes to this connects an account, and only the person can do that. Ask them to answer it.');
    }
    close(question);
    answered.set(question, allow);
    const answerer = person ? '' : `${from.name ?? 'An AI'} answered `;
    const ticked = allow && entry.box && entry.ticked ? ` (ticked: ${entry.box})` : '';
    log({ ...entry, from: from ?? {} }, `${answerer}${allow ? 'Allow' : 'Not now'}${ticked}: ${entry.text}`);
    // Before the action is done, so that what it changes is there when it answers.
    entry.onAnswer?.(allow, entry.ticked);
    entry.resolve({ allow, ticked: entry.ticked });
    return {};
  }

  return {
    ask,
    answer,
    settle,
    /** What was given with a waiting question, or nothing. */
    entry: (id) => pending.get(id),
    /** The ids of the waiting questions that pass `test`. */
    which: (test) => [...pending].filter(([, entry]) => test(entry)).map(([id]) => id),
  };
}
