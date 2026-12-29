// Built from canon/harbour-os/controls/assistant.md: it does things only through the Controls, and it waits while a
// question on the desktop waits for the person.

const FROM = { by: 'assistant', name: 'Assistant', mayAnswer: false };
const HOUR = 60 * 60 * 1000;
const ANSWERED = 'The desktop asked the person a question while this ran, and they have answered it. Look again before saying how it went.';

const no = (message) => ({ ok: false, code: 'not_allowed', message });
const idOf = (thing) => typeof thing === 'object' ? thing?.id : thing;

/**
 * `act` for one request. `onAsking(true)` while the person is being waited for. `onStop` is for **Stop it**.
 * @returns {(name: string, input: object, about: { signal: AbortSignal }) => Promise<object>}
 */
export function createAct(os, { onAsking = () => {}, onStop, hour = HOUR, settle = 250 } = {}) {
  const from = Object.freeze({ ...FROM, onStop });
  const before = new Set(os.records.all('questions').map((q) => q.id));

  /** The open questions that stand in this request's way. */
  const inTheWay = (input, answer) => os.records.all('questions').filter((q) => !before.has(q.id)
    || (q.for != null && (q.for === input?.program || q.for === idOf(answer?.program)))
    || q.id === idOf(answer?.question));

  /** Waits until those questions are gone. False when the time ran out. */
  function answered(questions, signal) {
    return new Promise((done) => {
      const ids = questions.map((q) => q.id);
      const finish = (value) => { clearTimeout(timer); end(); signal.removeEventListener('abort', stop); done(value); };
      const stop = () => finish(false);
      const look = () => { if (!os.records.all('questions').some((q) => ids.includes(q.id))) finish(true); };
      const end = os.records.on(look);
      const timer = setTimeout(stop, hour);
      signal.addEventListener('abort', stop);
      look();
    });
  }

  return async function act(name, input, { signal }) {
    if (name === 'answer') return no('A question on the desktop is for the person to answer.');
    if ((['close', 'press'].includes(name) || (name === 'arrange' && input?.size === 'minimised')) && input?.window
      && os.records.get('windows', input.window)?.shows?.screen === 'assistant') {
      return no('That is the window of this chat. It stays, so that the person can see it and stop you.');
    }
    const call = () => os.controls.do(name, input, from, { signal });
    // While the action runs, the desktop may already be asking.
    let asking = false;
    const tell = (now) => { if (now !== asking) onAsking(asking = now); };
    const watch = os.records.on(() => tell(inTheWay(input).length > 0));
    try {
      let answer = await call();
      // A program that was just started may ask a moment later.
      if (['run', 'open', 'start_again'].includes(name) && answer.ok) await new Promise((r) => setTimeout(r, settle));
      while (!signal.aborted) {
        const questions = inTheWay(input, answer);
        if (!questions.length) break;
        tell(true);
        if (!(await answered(questions, signal))) break;
        tell(false);
        questions.forEach((q) => before.add(q.id));
        // Asking again for these two carries on with the same thing.
        if ((name === 'install' && ['waiting', 'timed_out'].includes(answer.code)) || (name === 'wait' && answer.happened === false)) {
          answer = await call();
        } else {
          answer = { ...answer, note: ANSWERED };
          break;
        }
      }
      return answer;
    } finally {
      watch();
      tell(false);
    }
  };
}
