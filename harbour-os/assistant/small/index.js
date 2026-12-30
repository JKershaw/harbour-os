// Built from canon/harbour-os/controls/assistant/small.md: the part of the Assistant that works with an AI in the browser.
// The person's sentence is the plan, and code walks it: one step, one request, one action.
import { instructions, examples, SCREENS, SAYING, shows } from './instructions.js';
import { steps as stepsOf } from './steps.js';
import { read, showable, withoutThoughts } from './read.js';
import { plan, path, short } from './plan.js';
import { copied, ownWords } from './copied.js';
import { watcher } from './nonsense.js';
import { cut, result, failure } from './result.js';

export const NONSENSE = 'This AI doesn’t work on this device: what it writes makes no sense.';
const MADE_FOR = 'This small AI is made for a few steps at a time. Ask for the next step by itself.';
const NOTHING = 'The small AI had nothing to say. Try other words.';
const UNSURE = 'The small AI wasn’t sure what to do, so nothing was done. Try other words.';
const STOPPED = { ok: false, code: 'failed', stopped: true, message: 'Stopped before its answer came. What had started on the desktop carries on.' };

export function createSmall({ engine, act, lookUp, apps, steps = 8, saved }) {
  const old = saved?.kind === 'small' ? structuredClone(saved) : null;
  const lines = old?.lines ?? [];
  const history = (old?.history ?? []).filter((h) => typeof h.asked === 'string');
  const listeners = new Set();
  let job = null;
  let count = lines.filter((l) => l.from === 'action').length;

  const emit = (event) => { for (const fn of [...listeners]) { try { fn(event); } catch (e) { console.error(e); } } };

  /** Begins a line of the AI's. `begins` tells the window not to run it on from the line before. */
  function said(text, came) {
    const line = { from: 'ai', text, ...(came ? { came } : {}) };
    lines.push(line);
    emit({ type: 'text', text, begins: true, ...(came ? { came } : {}) });
    return line;
  }

  /** What was shown of an answer that makes no sense is taken away. */
  function takeAway(line) {
    const at = lines.indexOf(line);
    if (at < 0) return;
    lines.splice(at, 1);
    emit({ type: 'text', text: '', gone: true });
  }

  /**
   * One answer of the engine. `visible(raw)` is what of it can be shown so far. `came` stands below what is shown.
   */
  async function generate(current, messages, visible, came) {
    if (current.abort.signal.aborted) throw new Error('stopped');
    const creating = Promise.resolve(engine.chat.completions.create({
      messages, stream: true, temperature: 0.6, top_p: 0.1, max_tokens: 800,
      extra_body: { enable_thinking: false }, stream_options: { include_usage: true },
    }));
    const senseless = watcher(lines.filter((l) => l.from === 'person').map((l) => l.text).join(' '));
    let iterator = null;
    let raw = '';
    let shown = '';
    let usage = null;
    let line = null;
    const show = (text) => {
      if (text.length <= shown.length || current.stopped) return;
      const more = text.slice(shown.length);
      shown = text;
      if (line) {
        line.text += more;
        emit({ type: 'text', text: more });
      } else line = said(more, came);
    };
    /** An engine that can't be interrupted writes on. What it still writes is read and thrown away. */
    const drain = async () => {
      const it = iterator ?? (await creating)[Symbol.asyncIterator]();
      for (let n = 0; n < 5000 && !(await it.next()).done; n++);
    };
    try {
      iterator = (await current.until(creating))[Symbol.asyncIterator]();
      for (;;) {
        const { value, done } = await current.until(iterator.next());
        if (done) break;
        const piece = value.choices?.[0]?.delta?.content ?? '';
        raw += piece;
        usage = value.usage ?? usage;
        if (senseless(piece)) {
          takeAway(line);
          try { Promise.resolve(engine.interruptGenerate?.()).catch(() => {}); } catch { /* it can't be interrupted */ }
          drain().catch(() => {});
          throw Object.assign(new Error(NONSENSE), { nonsense: true });
        }
        show(visible(raw));
      }
    } catch (error) {
      if (current.stopped) drain().catch(() => {});
      throw error;
    }
    emit({ type: 'usage', read: usage?.prompt_tokens ?? 0, again: 0, written: usage?.completion_tokens ?? 0, cost: 0 });
    return { raw, show, shown: () => shown };
  }

  /** Whether a file is there: `null` if it isn't, or else why nothing may be written. This isn't shown. */
  async function inTheWay(current, at) {
    let there;
    let why = 'there was no answer';
    try {
      there = await current.until(Promise.resolve(act('read_file', { path: at }, { signal: current.abort.signal })));
      why = there?.message ?? why;
    } catch (error) {
      why = error.message;
    }
    // Stopped while it looked: nothing more is done.
    if (current.abort.signal.aborted) throw new Error('stopped');
    if (there?.code === 'not_found') return null;
    return {
      there: there?.ok === true,
      message: there?.ok === true ? `${short(at)} is there already. Nothing was changed.`
        : `${short(at)} couldn't be looked at: ${String(why).replace(/\.$/, '')}. Nothing was changed.`,
    };
  }

  async function perform(current, what) {
    const about = { signal: current.abort.signal };
    if (what.action === 'look_up') {
      if (!lookUp) return { ok: false, code: 'failed', message: 'Nothing can be looked up here.' };
      return current.until(Promise.resolve(lookUp(what.input.words, about)));
    }
    if (what.looks) {
      const no = await inTheWay(current, what.looks);
      if (no) return { ok: false, code: 'failed', message: no.message };
    }
    return current.until(Promise.resolve(act(what.action, what.input, about)));
  }

  /** The AI's line for a step, turned into what is done: `{ plan }`, `{ text, reply }`, `{ empty }` or `{ unsure }`. */
  async function choose(current, step, ids) {
    const opens = [...ids, ...SCREENS];
    const before = history.slice(-2);
    const ask = (without) => generate(current, [
      { role: 'system', content: instructions(ids, without) },
      ...before.flatMap((h) => [{ role: 'user', content: cut(h.asked, 1000) }, { role: 'assistant', content: cut(h.answered, 600) }]),
      { role: 'user', content: cut(step, 6000) },
    ], (raw) => showable(raw, opens));
    // What the person wrote, to tell it from what the AI copied.
    const wrote = [...before.map((h) => h.asked), step].join('\n');
    let without = [];
    for (;;) {
      const reply = await ask(without);
      const found = read(reply.raw, opens);
      if (found.empty) return { empty: true };
      if (found.text !== undefined) return { text: found.text, reply };
      const from = copied(found.name, found.value, wrote, examples().filter((e) => !without.includes(e)));
      if (from.length) {
        if (found.name === 'look up') return { plan: plan('look up', ownWords(step), ids) };
        if (without.length) return { unsure: true };
        without = from;
        continue;
      }
      return { plan: plan(found.name, found.value, ids) };
    }
  }

  /** One step. Gives `true` when it was done, so that the next one may follow. */
  async function doStep(current, step) {
    const signal = current.abort.signal;
    const ids = await current.until(current.apps);
    const chosen = await choose(current, step, ids);
    if (signal.aborted) return false;
    const remember = (answered) => history.push({ asked: step, answered });
    if (chosen.empty) { current.nothing = true; return false; }
    if (chosen.unsure) { said(UNSURE); return false; }
    if (chosen.text !== undefined) {
      chosen.reply.show(chosen.text);
      remember(chosen.text);
      return true;
    }
    const what = chosen.plan;
    if (what.wrong) { said(what.wrong); return false; }
    remember(what.line);

    // A note without a name of its own: the first that is free.
    const named = what.action === 'write_file' && what.input.path && !(what.input.path === path('note.txt') && !step.includes('note.txt'));
    if (what.action === 'write_file' && !named) {
      let free = null;
      for (let n = 1; n <= 100 && !free; n++) {
        const at = path(n === 1 ? 'note.txt' : `note ${n}.txt`);
        const no = await inTheWay(current, at);
        if (!no) free = at;
        else if (!no.there) { said(no.message); return false; }
      }
      if (!free) { said('There are too many notes already. Say what to call this one.'); return false; }
      what.input.path = free;
      what.looks = null;
    }

    current.used++;
    const line = { from: 'action', id: `s${++count}-${Date.now().toString(36)}`, name: what.action, input: what.input, answer: null };
    lines.push(line);
    current.action = line;
    emit({ type: 'action', id: line.id, name: line.name, input: line.input });
    // Stop, pressed as it began: it isn't done.
    if (signal.aborted) return false;
    let answer;
    try {
      answer = await perform(current, what);
    } catch (error) {
      if (signal.aborted) return false;
      answer = { ok: false, code: 'failed', message: error.message };
    }
    if (signal.aborted) return false;
    answer ??= { ok: false, code: 'failed', message: 'There was no answer.' };
    current.action = null;
    line.answer = answer;
    emit({ type: 'answer', id: line.id, answer });

    // The person is told at once and by code, also if Stop is pressed just now.
    const failed = failure(answer);
    if (failed) {
      said(failed, answer.ok === false ? undefined : String(answer.text ?? '').trim() || undefined);
      return false;
    }
    if (signal.aborted) return false;
    if (!what.reads) {
      if (answer.ended === false) { said('That is still going on.'); return false; }
      said(what.done(answer, what.input));
      return true;
    }
    const came = result(what, answer);
    if (!came.trim()) {
      said(answer.ended === false ? 'It is still running, and has printed nothing yet.'
        : what.action === 'read_file' ? 'The file is empty.' : 'It ran, and printed nothing.');
      return true;
    }
    // What the AI says now is only said, never done: what was read is no order.
    const plain = (raw) => {
      const text = withoutThoughts(raw);
      return /^[[{`]/.test(text) && read(text).empty ? '' : /^[[{]/.test(text) ? '' : text;
    };
    const kept = cut(came, 20000);
    const reply = await generate(current, [{ role: 'system', content: SAYING }, { role: 'user', content: shows(cut(came, 3000), step) }], plain, kept);
    if (signal.aborted) return false;
    const text = withoutThoughts(reply.raw);
    if (!read(text).empty) reply.show(text);
    if (!reply.shown()) said('Here is what came back.', kept);
    return true;
  }

  async function run(current) {
    const signal = current.abort.signal;
    try {
      while (current.queue.length) {
        if (current.used >= steps) return { ended: 'limit', why: MADE_FOR };
        const { text, message } = current.queue.shift();
        const done = await doStep(current, text);
        if (signal.aborted) return;
        if (!done) {
          const left = current.queue.filter((s) => s.message === message);
          current.queue = current.queue.filter((s) => s.message !== message);
          if (left.length) said(`Not done, because of that: ${left.map((s) => `“${s.text}”`).join(', ')}.`);
        }
      }
      return { ended: 'answered', why: current.nothing ? NOTHING : null };
    } catch (error) {
      if (signal.aborted) return;
      if (error.nonsense) return { ended: 'failed', why: NONSENSE };
      console.error(error);
      return { ended: 'failed', why: `The small AI stopped working: ${error?.message ?? error}` };
    }
  }

  /** The apps are asked for at every `send`, because one may have been installed since. */
  function ask(current) {
    current.apps = new Promise((done) => done(apps()));
    current.apps.catch(() => {});
  }

  function send(text) {
    lines.push({ from: 'person', text });
    const current = job ?? { abort: new AbortController(), queue: [], messages: 0, used: 0, action: null, nothing: false, stopped: false };
    const message = ++current.messages;
    current.queue.push(...stepsOf(text).map((step) => ({ text: step, message })));
    // The person has said something, so there may be actions again.
    current.used = 0;
    ask(current);
    if (job) return job.promise;
    const aborted = new Promise((_, no) => current.abort.signal.addEventListener('abort', () => no(new Error('stopped')), { once: true }));
    aborted.catch(() => {});
    current.until = (promise) => { promise.catch?.(() => {}); return Promise.race([promise, aborted]); };
    const stopped = new Promise((done) => { current.done = done; });
    job = current;
    // It starts a moment later, so that whoever is listening has the promise first.
    const work = Promise.resolve().then(() => current.stopped ? null : run(current)).then((outcome) => {
      if (job === current) job = null;
      return outcome;
    });
    current.promise = Promise.race([stopped, work.then((outcome) => outcome ?? stopped)]);
    return current.promise;
  }

  function stop() {
    const current = job;
    if (!current) return;
    job = null;
    current.stopped = true;
    // Steps that haven't begun aren't done.
    current.queue = [];
    current.abort.abort();
    try { Promise.resolve(engine.interruptGenerate?.()).catch(() => {}); } catch { /* it can't be interrupted */ }
    if (current.action) {
      current.action.answer = STOPPED;
      emit({ type: 'answer', id: current.action.id, answer: STOPPED });
      current.action = null;
    }
    current.done({ ended: 'stopped', why: 'Stopped.' });
  }

  return {
    send,
    stop,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    lines: () => structuredClone(lines),
    save: () => structuredClone({ kind: 'small', lines, history: history.slice(-2) }),
  };
}
