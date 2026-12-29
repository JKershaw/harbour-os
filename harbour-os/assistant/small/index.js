// Built from canon/harbour-os/controls/assistant/small.md: the part of the Assistant that works with an AI in the browser.
import { instructions } from './instructions.js';
import { read, saying } from './read.js';
import { fit } from './fit.js';
import { cut, messages } from './history.js';

const MADE_FOR = 'This small AI is made for one or two steps at a time. Ask for the next step by itself.';
const NOTHING = 'The small AI had nothing to say. Try other words.';
const STOPPED = { ok: false, code: 'failed', stopped: true, message: 'Stopped before its answer came. What had started on the desktop carries on.' };

export function createSmall({ engine, act, apps, steps = 8, saved }) {
  const old = saved?.kind === 'small' ? structuredClone(saved) : null;
  const lines = old?.lines ?? [];
  const history = old?.history ?? [];
  const listeners = new Set();
  let job = null;
  let count = lines.filter((l) => l.from === 'action').length;

  const emit = (event) => { for (const fn of [...listeners]) { try { fn(event); } catch (e) { console.error(e); } } };
  const heard = (content) => history.push({ role: 'user', content });
  const answered = (answer) => heard(`Answer: ${cut(JSON.stringify(answer))}`);
  const wrote = (name, input) => history.push({ role: 'assistant', content: JSON.stringify({ do: name, input }) });

  /** Begins a line of the AI's. `begins` tells the window not to run it on from the line before. */
  function said(text) {
    const line = { from: 'ai', text };
    lines.push(line);
    emit({ type: 'text', text, begins: true });
    return line;
  }

  /** The person is told what really happened, when the last action failed. */
  function tellFailure(current) {
    const { failure } = current;
    current.failure = null;
    if (failure) said(failure);
  }

  /** One answer of the engine. What it says is passed on while it is being written. */
  async function generate(current, list) {
    const creating = Promise.resolve(engine.chat.completions.create({
      messages: list, stream: true, temperature: 0, max_tokens: 800,
      extra_body: { enable_thinking: false }, stream_options: { include_usage: true },
    }));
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
      } else line = said(more);
    };
    try {
      iterator = (await current.until(creating))[Symbol.asyncIterator]();
      for (;;) {
        const { value, done } = await current.until(iterator.next());
        if (done) break;
        raw += value.choices?.[0]?.delta?.content ?? '';
        usage = value.usage ?? usage;
        show(saying(raw));
      }
    } catch (error) {
      if (current.stopped) {
        // An engine that can't be interrupted writes on. What it still writes is read and thrown away.
        const drain = async () => {
          const it = iterator ?? (await creating)[Symbol.asyncIterator]();
          while (!(await it.next()).done);
        };
        drain().catch(() => {});
      }
      throw error;
    }
    return { raw, show, usage, said: () => shown };
  }

  /** What an action does. The AI gets its answer. */
  async function perform(current, name, input) {
    const about = { signal: current.abort.signal };
    if (name === 'write_file') {
      // It never writes over a file. This look isn't shown and doesn't count.
      let there;
      let why = 'there was no answer';
      try {
        there = await current.until(Promise.resolve(act('read_file', { path: input.path }, about)));
        why = there?.message ?? why;
      } catch (error) {
        why = error.message;
      }
      // Stopped while it looked: nothing more is done.
      if (current.abort.signal.aborted) throw new Error('stopped');
      if (there?.code !== 'not_found') {
        const message = there?.ok === true
          ? `${input.path} is there already. Nothing was changed.`
          : `${input.path} couldn't be looked at: ${String(why).replace(/\.$/, '')}. Nothing was changed.`;
        return { ok: false, code: 'failed', message };
      }
    }
    return current.until(Promise.resolve(act(name, input, about)));
  }

  async function run(current) {
    const signal = current.abort.signal;
    let lastAsked = null;
    let used = 0;
    const finish = (ended, why = null) => {
      tellFailure(current);
      return { ended, why };
    };
    try {
      let ids = [];
      let from = null;
      for (;;) {
        const queued = current.queue.splice(0);
        if (queued.length) {
          from ??= history.length;
          queued.forEach(heard);
          used = 0;
          lastAsked = null; // the person has said something since
        }
        ids = await current.until(current.apps);
        const reply = await generate(current, messages(instructions(ids), history, from));
        if (signal.aborted) return;
        emit({ type: 'usage', read: reply.usage?.prompt_tokens ?? 0, again: 0, written: reply.usage?.completion_tokens ?? 0, cost: 0 });
        if (signal.aborted) return;
        const written = read(reply.raw);
        if (written.text !== undefined) {
          if (!written.text) {
            if (current.queue.length) continue;
            return finish('answered', reply.said() ? null : NOTHING);
          }
          reply.show(written.text);
          wrote('say', { text: written.text });
          if (current.queue.length) continue;
          return finish('answered');
        }
        let saidLast = false;
        const actions = written.broken ? [{ name: '', input: {}, broken: true, empty: written.empty }] : written.actions;
        for (const [i, a] of actions.entries()) {
          if (signal.aborted) return;
          const fitted = a.broken ? { wrong: 'That was not one JSON object. Answer with one object that has "do" and "input".' } : fit(a.name, a.input, ids);
          if (a.name === 'say' && !fitted.wrong) {
            if (i === 0) reply.show(fitted.input.text);
            else if (fitted.input.text) said(fitted.input.text);
            wrote('say', fitted.input);
            saidLast = true;
            continue;
          }
          saidLast = false;
          if (used >= steps) break;
          const asked = JSON.stringify([a.name, fitted.input ?? a.input]);
          if (asked === lastAsked && (current.failure || a.empty)) {
            if (current.queue.length) break;
            return finish('answered', a.empty ? NOTHING : null);
          }
          lastAsked = asked;
          used++;
          wrote(a.name, fitted.wrong ? a.input : { ...fitted.input, seconds: undefined });
          let line = null;
          if (!a.broken) {
            line = { from: 'action', id: `s${++count}-${Date.now().toString(36)}`, name: a.name, input: fitted.input ?? a.input, answer: null };
            lines.push(line);
            current.action = line;
            emit({ type: 'action', id: line.id, name: line.name, input: line.input });
          }
          // Stop, pressed as it began: it isn't done.
          if (signal.aborted) return;
          let answer;
          if (fitted.wrong) answer = { ok: false, code: 'bad_input', message: fitted.wrong };
          else {
            try {
              answer = await perform(current, a.name, fitted.input);
            } catch (error) {
              if (signal.aborted) return;
              answer = { ok: false, code: 'failed', message: error.message };
            }
          }
          if (signal.aborted) return;
          answer ??= { ok: false, code: 'failed', message: 'There was no answer.' };
          current.action = null;
          answered(answer);
          // `{}` was no action, so the person is told of none. What failed before it still counts.
          if (!a.empty) current.failure = answer.ok === false ? String(answer.message ?? 'It didn’t work.') : null;
          if (line) {
            line.answer = answer;
            emit({ type: 'answer', id: line.id, answer });
          }
        }
        // What was said meanwhile is still to be answered, with actions of its own.
        if (used >= steps && !current.queue.length) return finish('limit', MADE_FOR);
        if (saidLast && !current.queue.length) return finish('answered');
      }
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      return finish('failed', `The small AI stopped working: ${error?.message ?? error}`);
    }
  }

  /** The apps are asked for at every `send`, because one may have been installed since. */
  function ask(current) {
    current.apps = new Promise((done) => done(apps()));
    current.apps.catch(() => {});
  }

  function send(text) {
    lines.push({ from: 'person', text });
    if (job) {
      job.queue.push(text);
      ask(job);
      return job.promise;
    }
    const current = { abort: new AbortController(), queue: [text], action: null, failure: null, stopped: false };
    ask(current);
    const aborted = new Promise((_, no) => current.abort.signal.addEventListener('abort', () => no(new Error('stopped')), { once: true }));
    aborted.catch(() => {});
    current.until = (promise) => { promise.catch?.(() => {}); return Promise.race([promise, aborted]); };
    const stopped = new Promise((done) => { current.done = done; });
    job = current;
    const work = Promise.resolve().then(() => current.stopped ? null : run(current)).then((outcome) => {
      if (job === current) job = null;
      current.queue.splice(0).forEach(heard);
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
    current.abort.abort();
    try { Promise.resolve(engine.interruptGenerate?.()).catch(() => {}); } catch { /* it can't be interrupted */ }
    if (current.action) {
      answered(STOPPED);
      current.action.answer = STOPPED;
      emit({ type: 'answer', id: current.action.id, answer: STOPPED });
      // That was the last action, and nobody knows yet how it went.
      current.failure = null;
    } else tellFailure(current);
    current.queue.splice(0).forEach(heard);
    current.done({ ended: 'stopped', why: 'Stopped.' });
  }

  return {
    send,
    stop,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    lines: () => structuredClone(lines),
    save: () => structuredClone({ kind: 'small', lines, history }),
  };
}
