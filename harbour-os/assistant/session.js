// Built from canon/harbour-os/controls/assistant.md: the chat of the open workspace, and the request being worked on.
import { createTalk } from './talk/index.js';
import { createSmall, NONSENSE } from './small/index.js';
import { lookUp } from './wikipedia.js';
import { createAct } from './act.js';
import { instructions, appList } from './instructions.js';
import { describe, SCREENS } from './words.js';
import * as config from './config.js';

const NAME = 'assistant';
const KEPT = 40000;

/** What the AI remembers, without keeping long answers twice: its lines are only used to sum up. */
function slim(record) {
  for (const line of record?.lines ?? []) {
    if (line.came?.length > 1000) line.came = `${line.came.slice(0, 1000)}…`;
    if (line.from !== 'action' || !line.answer) continue;
    const whole = JSON.stringify(line.answer);
    if (whole.length > 1000) line.answer = { ok: line.answer.ok, cut: `${whole.slice(0, 1000)}…` };
  }
  return record;
}

export function createSession(os, engines) {
  let log = []; // { t: 'person'|'ai'|'action'|'usage'|'note', ... }
  let ai = null; // { family: 'talk'|'small', record }: what the AI itself remembers
  let told = null; // the instructions this chat started with
  let stamp = null;
  let request = null;
  let status = null;
  let saveTimer = null;
  const handles = new Map();
  const listeners = new Set();

  const tell = (change) => { for (const fn of [...listeners]) fn(change); };
  const setStatus = (next) => { status = next; tell({ type: 'status' }); };
  const hide = (v) => typeof v === 'string' ? os.permissions.hide(v)
    : Array.isArray(v) ? v.map(hide)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hide(x)])) : v;

  /** Takes the chat from the workspace, when it is a newer one than we have. */
  function load() {
    if (request) return;
    const kept = os.records.value(NAME);
    if ((kept?.stamp ?? null) === stamp) return;
    const copy = kept ? JSON.parse(JSON.stringify(kept)) : {};
    stamp = copy.stamp ?? null;
    log = copy.log ?? [];
    ai = copy.ai ?? null;
    told = copy.told ?? null;
    handles.clear();
    for (const entry of log) {
      if (entry.t !== 'action') continue;
      remember(entry);
      // Left in the middle by a reload or a closed tab.
      if (entry.state === 'doing' || entry.state === 'waiting' && !entry.answer) Object.assign(entry, { state: 'failed', said: `${entry.said}, cut short` });
    }
    if (copy.running === 'small') tellCutShort();
    tell({ type: 'all' });
  }

  /** A reload ended a request of the small AI. When its last action had failed, the person is still told. */
  function tellCutShort() {
    const since = log.slice(log.findLastIndex((e) => e.t === 'usage' || e.t === 'note') + 1);
    const answer = since.findLast((e) => e.t === 'action')?.answer;
    const told = since.slice(since.findLastIndex((e) => e.t === 'action') + 1).some((e) => e.t === 'ai');
    if (!told && answer?.ok === false && !answer.stopped && answer.message) log.push({ t: 'ai', text: String(answer.message) });
  }

  function persist() {
    clearTimeout(saveTimer);
    saveTimer = null;
    stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const record = request?.talk ? { family: request.family, record: slim(request.talk.save()) } : ai;
    os.records.setValue(NAME, hide({ stamp, told, ai: record, log, ...(request?.family === 'small' ? { running: 'small' } : {}) }));
  }
  const persistSoon = () => { saveTimer ??= setTimeout(persist, 500); };

  function add(entry) {
    log.push(entry);
    tell({ type: 'add', entry });
    persistSoon();
    return entry;
  }

  function remember(entry) {
    // `find` in a window lists things to use too.
    if (!['look', 'find'].includes(entry.name) || !Array.isArray(entry.answer?.things)) return;
    for (const thing of entry.answer.things) {
      handles.set(thing.handle, { name: thing.name || `a ${thing.kind ?? 'thing'}`, where: entry.names?.window });
    }
  }

  /** What the things in an input are called now. Kept with the line, because they may be gone later. */
  function namesFor(input = {}) {
    const attempt = (fn) => { try { return fn() || undefined; } catch { return undefined; } };
    const app = (id) => attempt(() => os.records.get('apps', id)?.name) ?? id;
    const program = attempt(() => input.program != null && os.records.get('programs', input.program));
    return {
      window: attempt(() => input.window != null && (os.desktop.title(input.window) || SCREENS[os.records.get('windows', input.window)?.shows?.screen])),
      program: program ? (program.line ? `“${program.line.slice(0, 40)}”` : app(program.app)) : undefined,
      app: input.app != null ? app(input.app) : undefined,
      handle: input.handle != null ? handles.get(input.handle) : undefined,
    };
  }

  function redraw(entry, asking = false) {
    const names = { window: () => entry.names.window, program: () => entry.names.program, app: () => entry.names.app, handle: () => entry.names.handle };
    const line = describe(entry.name, entry.input, entry.answer, names, asking);
    Object.assign(entry, { said: line.text, state: line.state });
    tell({ type: 'change', entry });
  }

  function listen(talk, current) {
    let writing = null;
    talk.on((event) => {
      if (request !== current) return;
      if (event.type === 'text' && event.gone) {
        const at = writing ? log.indexOf(writing) : -1;
        if (at >= 0) log.splice(at, 1);
        writing = null;
        tell({ type: 'all' });
        persistSoon();
        return;
      }
      if (event.type === 'text') {
        setStatus({ kind: 'writing' });
        if (event.begins) writing = null;
        if (!writing) writing = add({ t: 'ai', text: '', ...(event.came ? { came: event.came } : {}) });
        writing.text += event.text;
        tell({ type: 'change', entry: writing });
        persistSoon();
        return;
      }
      writing = null;
      if (event.type === 'action') {
        const entry = { t: 'action', id: event.id, name: event.name, input: event.input, answer: null, names: namesFor(event.input) };
        add(entry);
        redraw(entry);
        current.action = entry;
        setStatus({ kind: 'working' });
        persist();
      } else if (event.type === 'answer') {
        const entry = log.findLast((e) => e.t === 'action' && e.id === event.id);
        if (entry) {
          const size = JSON.stringify(event.answer).length;
          entry.answer = size <= KEPT ? event.answer : { ok: event.answer.ok, code: event.answer.code, message: event.answer.message, cut: `${JSON.stringify(event.answer).slice(0, KEPT)}… (${size - KEPT} more characters)` };
          remember({ ...entry, answer: event.answer });
          redraw(entry);
        }
        current.action = null;
        setStatus({ kind: 'working' });
        persist();
      } else if (event.type === 'waiting') {
        setStatus({ kind: 'busy', until: Date.now() + event.seconds * 1000, why: event.why });
      } else if (event.type === 'usage') {
        const u = current.usage ??= { read: 0, again: 0, written: 0, cost: null };
        u.read += event.read;
        u.again += event.again;
        u.written += event.written;
        if (event.cost != null) u.cost = (u.cost ?? 0) + event.cost;
      }
    });
  }

  /** Makes the talk, or the small AI's one, for one request. */
  async function prepare(current) {
    const chosen = config.load();
    const act = createAct(os, {
      // **Stop it** on the desktop's label. The label stays a while, so it ends whatever is being answered by then.
      onStop: () => stop(),
      onAsking(asking) {
        if (request !== current) return;
        if (current.action) redraw(current.action, asking);
        setStatus({ kind: asking ? 'asking' : 'working' });
      },
    });
    const steps = Math.max(1, Math.round(Number(chosen.steps)) || 50);
    if (chosen.ai === 'small') {
      current.family = 'small';
      current.size = chosen.size;
      setStatus({ kind: 'starting' });
      // Starting one size would end the download of the other.
      if (engines.progress && engines.progress.size !== chosen.size) {
        throw new Error('The other size is still being downloaded. Wait for it, or cancel it under “Change AI”.');
      }
      const engine = await engines.start(chosen.size);
      if (!engine) throw new Error('Cancelled.');
      // Stopped while it was starting: nobody is going to use it now.
      if (request !== current) {
        engines.rest();
        return null;
      }
      engines.busy();
      return createSmall({
        engine, act, lookUp, steps: Math.min(8, steps), saved: ai?.family === 'small' ? ai.record : undefined,
        apps: async () => appList(os).map((a) => a.id),
      });
    }
    current.family = 'talk';
    const service = await config.service(os, chosen);
    if (!service) throw Object.assign(new Error('There is no AI to ask yet.'), { choose: true });
    told ??= instructions(appList(os));
    return createTalk({
      service, act, steps,
      instructions: told,
      tools: os.controls.actions.filter((a) => a.name !== 'answer').map(({ name, description, input }) => ({ name, description, input })),
      saved: ai?.family === 'talk' ? ai.record : undefined,
    });
  }

  function end(current, outcome) {
    if (request !== current) return;
    if (current.talk) ai = { family: current.family, record: slim(current.talk.save()) };
    request = null;
    const u = current.usage;
    if (u && (u.read || u.written || current.family === 'small')) add({ t: 'usage', ...u, free: current.family === 'small' });
    const nonsense = current.family === 'small' && outcome.why === NONSENSE;
    // Only an AI that has been asked something has been tried.
    if (current.talk && current.family === 'small' && (nonsense || outcome.ended === 'answered')) config.did(current.size, { nonsense });
    const smaller = nonsense ? config.smaller(current.size) : null;
    if (outcome.why) add({ t: 'note', text: outcome.why, bad: outcome.ended === 'failed' || outcome.ended === 'declined', offer: outcome.ended === 'failed', ...(smaller ? { smaller } : {}) });
    if (current.family === 'small') {
      if (outcome.ended === 'failed') engines.release();
      else engines.rest();
    }
    status = null;
    persist();
    tell({ type: 'status' });
  }

  async function send(text) {
    text = os.permissions.hide(text.trim());
    if (!text) return;
    load();
    if (request) {
      add({ t: 'person', text });
      if (request.talk) request.talk.send(text);
      else request.early.push(text);
      return;
    }
    const current = { early: [], talk: null, action: null, usage: null, stopped: false };
    request = current;
    add({ t: 'person', text });
    setStatus({ kind: 'working' });
    persist();
    try {
      const talk = await prepare(current);
      if (request !== current) return;
      if (ai && ai.family !== current.family) add({ t: 'note', text: 'This is another AI. It doesn’t know what was said before.' });
      current.talk = talk;
      listen(talk, current);
      setStatus({ kind: 'working' });
      const promise = talk.send(text);
      for (const more of current.early) talk.send(more);
      end(current, await promise);
    } catch (error) {
      if (request !== current) return;
      console.error(error);
      const small = current.family === 'small';
      end(current, { ended: 'failed', why: small ? `The small AI couldn’t start. ${error.message}` : error.message });
    }
  }

  function stop(why = 'Stopped.') {
    const current = request;
    if (!current) return;
    current.talk?.stop();
    end(current, { ended: 'stopped', why });
  }

  function clear() {
    stop();
    log = [];
    ai = told = null;
    handles.clear();
    persist();
    tell({ type: 'all' });
  }

  return {
    load,
    send,
    stop,
    clear,
    get log() { return log; },
    get status() { return status; },
    get working() { return request !== null; },
    /** Which AI is at work: `talk`, `small` or undefined. */
    get family() { return request?.family; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
