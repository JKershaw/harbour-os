// Built from canon/harbour-os/controls.md and canon/parts.md: the one list of actions that the screen, an AI and a
// script all use.
//
// It keeps nothing in the browser. Handles hold the second in which the desktop was loaded, so that none comes twice.

import { about as account } from './about.js';
import { copy, names } from './actions.js';
import { createBusy, PATIENCE } from './busy.js';
import { check } from './check.js';
import { cover } from './cover.js';
import { createLine } from './line.js';
import { createLook } from './look.js';
import { createPages } from './pages.js';
import { createUse } from './use.js';
import { createWait } from './wait.js';
import { offerTools } from './tools.js';
import { pageScript } from './page-script.js';
import { isTold, say } from './say.js';
import { copyWith, cutBetweenWords, frontOf, hasEnded, sentence, sleep } from './small.js';
import { answerFor, some, trouble, CODES } from './trouble.js';

/** These wait for the runtime, and would wait for ever for one that has gone. */
const NEEDS_RUNTIME = new Set(['open', 'run', 'close', 'reload', 'stop', 'start_again', 'type', 'press', 'read_file', 'write_file', 'delete_file', 'install', 'uninstall', 'wait']);
/** These can't even begin before the desktop is ready. */
const NEEDS_READY = new Set(['open', 'run', 'start_again', 'read_file', 'write_file', 'delete_file', 'install', 'uninstall']);
/** The label on the desktop goes 5 seconds after the last word about it, so a long action says it again. */
const STILL = 3000;
/** What of these an AI or a script does in a window waits while the person is using it. */
const AFTER_THE_PERSON = new Set(['type', 'press', 'use']);
/** Where every program finds which AIs there are. Settings writes it. */
const AIS = '/home/me/.harbour-os/ais.json';
const AGAIN = Symbol('again');
/** As long as a line of Activity can be. Records would cut a longer one anywhere. */
const LONGEST_LINE = 2000;

export function create(os) {
  const handlers = new Map();
  const line = createLine();
  let begun = false;
  /** Who made `use` or `press` press something in the desktop, while it is being pressed. */
  let pressing = null;

  /** Secrets covered, also those that a line break cuts in two. Everything that Controls gives out goes through this. */
  const hidden = (text) => cover(text, os.permissions.hide);

  const pages = createPages(os, { hidden });
  const looking = createLook(os, { pages, screenOf, hidden });
  const using = createUse(os, { pages, looking, pressAs, hidden });
  const waiting = createWait(os, { pages });
  const busy = createBusy(os, { pages });
  /** Per window, what waits for the person to be still, in the order in which it came. */
  const gates = new Map();
  /** What has been asked for and not answered, also what waits its turn, so that **Stop it** ends it. */
  const running = new Set();
  let scriptStopped = false;

  const own = { about: (input, from) => account(os, from, names), status, list, look: looking.look, wait: waiting.wait, reload: waiting.reload, use: using.use, press: using.press };
  for (const [name, fn] of Object.entries(own)) handlers.set(name, fn);

  // ——— Doing ———

  /** Does one action. It gives a promise of the answer, and never fails. */
  function perform(name, input, from, { signal = new AbortController().signal } = {}) {
    // This has to be known before anything else happens, while the click is still under way.
    const press = pressing;
    const who = press ? press.from : { ...from, by: ['person', 'assistant', 'outside'].includes(from?.by) ? from.by : 'script' };
    let ready;
    try { ready = check(name, input); } catch (error) { return heard(press, Promise.resolve(finish(answerFor(who.by === 'script' && scriptStopped ? stopped() : error), null, who))); }
    const { action } = ready;
    const one = { by: who.by, name: who.name, stop: new AbortController() };
    const ended = AbortSignal.any([signal, one.stop.signal]);
    if (who.by !== 'person') running.add(one);
    const waits = name === 'wait' || name === 'install' || (name === 'run' && ready.input.seconds > 0);
    const run = (window) => {
      const mine = {};
      // `act` changes the ids in the input into what the records have, so each try gets its own.
      return line({ isPerson: who.by === 'person', holds: !waits, press }, () => act(action, { ...ready.input }, who, signal, one, mine, window), () => mine.started);
    };
    const window = !press && who.by !== 'person' && begun && AFTER_THE_PERSON.has(name) ? windowFor(name, ready.input) : undefined;
    const asked = window === undefined ? run()
      : !gates.has(window) && !busy.is(window) ? run(window).then((answer) => (answer === AGAIN ? afterThePerson(window) : answer))
      : afterThePerson(window);
    const over = () => running.delete(one);
    asked.then(over, over);
    return heard(press, asked);

    function afterThePerson(id) {
      const until = Date.now() + PATIENCE;
      const before = gates.get(id) ?? Promise.resolve();
      const result = before.then(async () => {
        for (;;) {
          try { await busy.still(id, until, ended); } catch (error) { return finish(answerFor(error), action, who, ready.input, await about(name, ready.input).catch(() => ({ name: 'a window that has closed' }))); }
          const answer = await run(id);
          if (answer !== AGAIN) return answer;
        }
      });
      const done = result.then(() => {}, () => {});
      gates.set(id, done);
      done.then(() => { if (gates.get(id) === done) gates.delete(id); });
      return result;
    }
  }

  /** What a press asked for and didn't get is kept, so that `use` and `press` don't say that all went well. */
  function heard(press, asked) {
    asked.then((answer) => { if (press && !answer.ok) press.failed ??= answer; });
    return asked;
  }

  /** The window that typing, pressing a key or using a thing would be in, or undefined. */
  function windowFor(name, input) {
    const window = name === 'type' ? os.desktop.windowOf(input.program) : name === 'press' ? input.window : looking.nameOf(input.handle)?.window;
    return window === null || window === undefined ? undefined : String(window);
  }

  /**
   * **Stop it**: what this asker has under way ends, and it is told through `onStop`, so that the Assistant ends its
   * answer and Outside its connection. A script gets nothing more until the page is loaded again.
   */
  function stopIt(who) {
    if (who.by === 'script') scriptStopped = true;
    // Stopping one script stops them all, whatever they call themselves.
    for (const one of running) if (one.by === who.by && (who.by === 'script' || one.name === who.name)) one.stop.abort();
    // After that, so that what was cut off says that it was stopped, and not that the asker cancelled it.
    quietly(() => who.onStop?.());
  }

  const stopped = () => trouble('not_allowed', 'The person pressed Stop it.');

  async function act(action, input, who, signal, one, mine, window) {
    const { name } = action;
    const ended = AbortSignal.any([signal, one.stop.signal]);
    // The person began to use the window while this waited its turn.
    if (window !== undefined && !ended.aborted && busy.is(window)) return AGAIN;
    let is = { name: '' };
    let answer;
    let done = () => {};
    try {
      if (one.stop.signal.aborted || (who.by === 'script' && scriptStopped)) throw stopped();
      if (signal.aborted) throw cancelled();
      if (!begun) throw trouble('not_ready', 'The desktop is still starting. Try again in a moment.');
      const state = os.starting.state();
      if (NEEDS_READY.has(name) && (!state.ready || state.blocked)) throw trouble('not_ready', whyNotReady(state));
      // Whoever may not answer is told that, also about a question that isn't there.
      try { lookUp(input); } catch (error) { if (name === 'answer') mayAnswer(who); throw error; }
      if (name === 'change') noSecrets(input, who);
      is = await about(name, input);
      const fn = name === 'find' && input.window !== undefined ? looking.find : handlers.get(name);
      if (!fn) throw trouble('not_ready', `Nothing here can do \`${name}\` yet.`);
      done = keepTelling(who, is.window);
      const asker = { ...who };
      begunBy.set(asker, mine);
      let work = Promise.resolve(fn(input, asker, ended));
      if (NEEDS_RUNTIME.has(name)) work = Promise.resolve(os.programs.guard(work));
      answer = { ...await orCancelled(work, ended), ok: true };
    } catch (error) {
      answer = answerFor(one.stop.signal.aborted ? stopped() : error);
    }
    done(answer);
    return finish(answer, action, who, input, is);
  }

  /** What the presses of an action have begun. The next action waits for that too. */
  const begunBy = new WeakMap();
  const cancelled = () => trouble('failed', 'It was cancelled before there was an answer. What had begun may still go on.');
  const orCancelled = (work, signal) => new Promise((resolve, reject) => {
    const stop = () => reject(cancelled());
    signal.addEventListener('abort', stop);
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });

  /** Covers up secrets, and writes the line for Activity. */
  function finish(answer, action, who, input, is) {
    const hide = begun ? hidden : (text) => text;
    // The person's own editor must get the file as it is. Saving it again would put the dots into it.
    const asItIs = action?.name === 'read_file' && who.by === 'person' && answer.ok;
    const clean = copyWith(answer, asItIs ? (text) => text : hide);
    if (begun && action && isTold(action, who)) {
      quietly(() => os.records.log({
        type: 'action',
        // Covered before `say` cuts it short, so that no half of a secret is left, and after, for what `say` adds.
        text: cutBetweenWords(hide(say(action.name, copyWith(input, hide), { ...is, name: hide(is.name) }, copyWith(answer, hide))), LONGEST_LINE),
        from: { by: who.by, name: who.name ?? { person: 'You', assistant: 'Assistant', outside: 'An AI', script: 'A script' }[who.by] },
        app: is.app,
        program: is.program ?? idOf(answer.program),
      }));
    }
    return clean;
  }

  /** The teal outline and the label at the top, for everybody but the person. */
  function keepTelling(who, window) {
    if (who.by === 'person') return () => {};
    const stop = () => stopIt(who);
    const tell = (id) => quietly(() => os.desktop.using({ ...who, stop }, id !== undefined && id !== null && os.records.get('windows', id) ? id : undefined));
    tell(window);
    const timer = setInterval(() => tell(window), STILL);
    return (answer) => { clearInterval(timer); tell(idOf(answer.window) ?? window); };
  }

  /** `fn` presses something in the desktop. Whatever that asks for straight away is asked for by `from`. */
  function pressAs(from, fn) {
    const press = { from: { ...from }, last: Promise.resolve() };
    const mine = begunBy.get(from);
    pressing = press;
    let why;
    try { why = fn(); } finally {
      // Handlers may be `async`. A real click can't come in between, because it never interrupts promises.
      let turns = 25;
      const later = () => { if (--turns) Promise.resolve().then(later); else if (pressing === press) pressing = null; };
      later();
    }
    const started = sleep(0).then(() => press.last);
    if (mine) mine.started = started;
    return { why, started, press };
  }

  /** Waiting doesn't help while somebody has to decide something, so that is said instead. */
  function whyNotReady({ stage, blocked }) {
    if (!blocked) return `The desktop isn't ready yet: ${stage || 'it is starting'}. \`status\` says when it is.`;
    const choices = blocked.choices.map((one) => `“${one}”`).join(', ');
    return `The desktop can't open yet: ${sentence(blocked.why)} ${choices ? `Ask the person to choose: ${choices}. ` : ''}\`status\` says how it stands.`;
  }

  // ——— Checks that need the records ———

  /** Who may answer at all. Permissions has the rest, such as that nobody answers about themselves. */
  function mayAnswer(who) {
    if (who.by === 'person' || (who.by !== 'assistant' && who.mayAnswer === true)) return;
    throw trouble('not_allowed', 'Only the person can answer this. Ask them to answer it.');
  }

  /** Finds what the ids in the input mean, and puts in the id as the record has it. */
  function lookUp(input) {
    const find = (key, kind, others) => {
      if (!(key in input)) return;
      const record = os.records.get(kind, input[key]) ?? os.records.all(kind).find((one) => String(one.id) === String(input[key]));
      if (!record) throw trouble('not_found', others(`\`${input[key]}\``));
      input[key] = record.id;
    };
    const ids = (kind, more) => os.records.all(kind).map((one) => `\`${one.id}\`${more ? ` (${more(one)})` : ''}`);
    const there = (list, none) => (list.length ? `There are: ${some(list)}.` : none);
    find('app', 'apps', (id) => `There is no app called ${id}. ${there(ids('apps'), 'None are installed.')}`);
    find('window', 'windows', (id) => `There is no window ${id}. It may have closed. ${there(ids('windows', (one) => os.desktop.title(one.id)), 'None are open.')}`);
    find('program', 'programs', (id) => `There is no program ${id}. ${there(ids('programs', (one) => `${one.line ?? one.app}, ${one.state}`).slice(-20), 'None have been started.')}`);
    find('question', 'questions', (id) => `There is no question ${id}. It may have been answered already. ${there(ids('questions'), 'None are waiting.')}`);
    if ('screen' in input) {
      const screens = os.desktop.screens();
      if (!screens.some((one) => one.name === input.screen)) throw trouble('not_found', `There is no screen called \`${input.screen}\`. ${there(screens.map((one) => `\`${one.name}\``), 'There are none.')}`);
    }
  }

  const isSecret = (app, name) => Boolean(app.settings?.[name]?.secret || app.wants?.some((one) => one.name === name && one.secret));

  function noSecrets({ app, settings }, who) {
    if (!settings || who.by === 'person') return;
    const record = os.records.get('apps', app);
    const secret = Object.keys(settings).find((name) => isSecret(record, name));
    if (secret) throw trouble('not_allowed', `\`${secret}\` is a secret, and only the person can fill it in. Ask them to do that on the page of ${record.name} in the Store.`);
  }

  /** What an action is about, asked before it is done, because a window that has closed has no title. */
  async function about(name, input) {
    if (name === 'use') {
      const thing = looking.nameOf(input.handle);
      const where = thing && thing.window !== null && os.records.get('windows', thing.window) ? os.desktop.title(thing.window) : '';
      return { ...ofWindow(thing?.window), name: thing ? `${thing.name || 'something without a name'}${where ? ` in ${where}` : ''}` : 'something that isn\'t there' };
    }
    if (input.window !== undefined) return { ...ofWindow(input.window), name: os.desktop.title(input.window) };
    if (input.program !== undefined) {
      const window = os.desktop.windowOf(input.program) ?? undefined;
      const { app, line: command } = os.records.get('programs', input.program);
      return { window, program: input.program, app, name: command ?? (window !== undefined ? os.desktop.title(window) : os.records.get('apps', app)?.name ?? app) };
    }
    if (input.app !== undefined) return { app: input.app, name: os.records.get('apps', input.app).name ?? input.app };
    if (name === 'install' && input.source.startsWith('program:')) {
      const program = os.records.get('programs', input.source.slice('program:'.length));
      return { name: input.name ?? program?.line ?? os.records.get('apps', program?.app)?.name ?? input.source, program: program?.id };
    }
    if (input.screen !== undefined) return { name: os.desktop.screens().find((one) => one.name === input.screen)?.title ?? input.screen };
    if (input.question !== undefined) return { name: os.records.get('questions', input.question).text };
    return { name: '' };
  }

  function ofWindow(id) {
    const window = id !== undefined && id !== null ? os.records.get('windows', id) : undefined;
    const program = window?.shows.program;
    return { window: window?.id, program, app: program ? os.records.get('programs', program)?.app : undefined };
  }

  // ——— Looking ———

  async function status() {
    const { version, stage, ready, blocked } = os.starting.state();
    const windows = os.records.all('windows');
    return {
      version,
      workspace: (await os.files.workspace)?.name,
      stage,
      // While something has to be decided first, the desktop isn't ready, whatever else is.
      ready: Boolean(ready && !blocked),
      ...(blocked && { blocked: { why: blocked.why, choices: [...blocked.choices] } }),
      ...howSaved(),
      layout: os.desktop.layout?.().now ?? 'desktop',
      front: frontOf(windows)?.id ?? null,
      windows: windows.length,
      programs: os.records.all('programs').filter((one) => !hasEnded(one)).length,
      questions: os.records.all('questions'),
      space: os.desktop.space(),
    };
  }

  /** Whether the files are saved and, while they aren't, what Files knows about that. */
  function howSaved() {
    const { saved, own, progress, why } = os.files.state();
    if (saved === 'saved') return { saved };
    const saving = { own_files_safe: own?.safe, own_files_saved_at: own?.at, doing: progress?.doing, done: progress?.done, total: progress?.total, why };
    return { saved, saving: Object.fromEntries(Object.entries(saving).filter(([, one]) => one !== null && one !== undefined)) };
  }

  async function list({ what }) {
    if (what === 'ais') return { items: await ais() };
    if (what === 'screens') return { items: os.desktop.screens().map(({ name, title }) => ({ name, title })) };
    const items = os.records.all(what);
    if (what !== 'apps') return { items };
    return { items: items.map((app) => ({ ...app, ...(app.settings && { settings: Object.fromEntries(Object.entries(app.settings).map(([name, value]) => [name, isSecret(app, name) ? { secret: true } : value])) }) })) };
  }

  async function ais() {
    try {
      return JSON.parse(new TextDecoder().decode(await os.programs.guard(os.runtime.files.read(AIS))));
    } catch (error) {
      if (error?.code === 'ENOENT') throw trouble('not_ready', 'The list of AIs hasn\'t been written yet. It is written after each start, so try again in a moment.');
      // One of ours, such as that the runtime has gone, says what it means already.
      if (CODES.includes(error?.code)) throw error;
      throw trouble('failed', `The list of AIs can't be read just now. It is written afresh at each start, or look at it with \`read_file\`: ${AIS}`);
    }
  }

  /** What a program's terminal shows. Desktop has it as the action `read_terminal`. */
  async function screenOf(program, from) {
    const fn = handlers.get('read_terminal');
    try {
      if (fn) return (await fn({ program, what: 'screen' }, from, new AbortController().signal)).text ?? '';
    } catch { /* then as much as would fit on one */ }
    // Covered before it is cut, or the second half of a secret could be left at the top.
    return hidden((await os.programs.text(program)) ?? '').trimEnd().split('\n').slice(-24).join('\n');
  }

  const controls = {
    do: perform,

    /** The list, as a copy: `{ name, description, input, changes }`, with `input` as JSON Schema. */
    get actions() { return copy(); },

    /** Puts in what does an action. */
    handle(name, fn) {
      if (!names.includes(name)) throw new Error(`There is no action called ${name}`);
      handlers.set(name, fn);
      return () => { if (handlers.get(name) === fn) handlers.delete(name); };
    },

    /** `fn({ window, kind, title, delta, x, y })` for what a page tells the desktop. */
    onPage: (fn) => pages.on(fn),

    begin() {
      pages.begin();
      looking.begin();
      busy.begin();
      begun = true;
      // An AI that is built into the browser gets the same list, and counts as a script.
      offerTools(copy(), (name, input, options) => perform(name, input, { by: 'script' }, options));
      if (globalThis.location) Promise.resolve(os.runtime.addToPages(pageScript(globalThis.location.origin))).catch((error) => console.error(error));
    },
  };

  // For a test, for somebody at the browser's console, and for an AI that drives the browser. Each counts as a script.
  if (globalThis.window) {
    globalThis.harbour = { do: (name, input) => perform(name, input, { by: 'script' }), get actions() { return copy(); } };
  }
  return controls;
}

const idOf = (value) => (value && typeof value === 'object' ? value.id : value ?? undefined);
const quietly = (fn) => { try { const done = fn(); done?.catch?.((error) => console.error(error)); } catch (error) { console.error(error); } };
