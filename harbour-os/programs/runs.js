// Page: harbour-os/programs.md. From asking for a program to its end. One run is one program; the word is used here
// for what this session knows about it, and "record" for what everybody sees.
import { createGone } from './gone.js';
import { createKept } from './kept.js';
import { createOutput, lastLines, plain } from './output.js';
import { createPackages } from './packages.js';
import { createPages } from './pages.js';
import { createProcesses } from './processes.js';
import { createTmux } from './tmux.js';
import { askProgram, inWords, lastStepAt, printedAddress, readBack, readCode, signInAt, stateOf } from './sign-in.js';
import { createTyping } from './typing.js';
import { GLOBAL, HOME, whatToRun } from './environment.js';
import { ago, fail, names, short, whyCrashed } from './words.js';

const TERMINAL = 'terminal';
const FIRST_PORT = 4001;
/** How long a link waits for its port, or a port for its link. */
const LINK_WAIT = 30_000;
/** A program that draws its own field has taken in what was pasted when it has drawn it and is quiet again. */
const DRAWN = 300;
const NOT_DRAWN = 3000;
const NO_ANSWER = 1500;
/** How long `tmux` has, after a session has ended well, to say that it was the one who ended it. */
const CLOSE_WAIT = 2000;

const later = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const ignore = () => {};

/** @param {object} os @param {object} times milliseconds, only changed by tests */
export function createRuns(os, { patience = 5000, afterForce = 5000, tick = 1000 } = {}) {
  const { records } = os;
  /** Every run of this session, by the id of its program. The one started or typed into last is the last. */
  const runs = new Map();
  const kept = createKept(records);
  const packages = createPackages(os);
  let nextPort = FIRST_PORT;
  let prepared = null;
  let restarts = 0; // how often the runtime was made anew or is about to be
  let closeNotice = null;
  let toldAt = -Infinity;
  let wentAt = -1;

  const alive = () => [...runs.values()].filter((run) => !run.ended && !run.dying);
  const windowOf = (id) => records.all('windows').find(({ shows }) => shows?.program === id && (shows.port === undefined || shows.port === null))?.id;
  const nameOf = (run) => run.session?.name ?? (run.line === undefined ? records.get('apps', run.app)?.name ?? run.app : short(run.line));
  const log = (run, text) => records.log({ type: 'program', text, app: run.app, program: run.id });

  function touch(run) {
    runs.delete(run.id);
    runs.set(run.id, run);
  }

  function change(run, fields) {
    const record = records.get('programs', run.id);
    if (!record) return;
    const news = fields.state && fields.state !== record.state ? { ...fields, since: Date.now() } : fields;
    records.change('programs', run.id, news);
  }

  // ---- When everything dies

  const gone = createGone({
    tick,
    question: () => os.runtime.files.list(HOME),
    async trial() {
      const program = await os.runtime.run({ command: 'node', args: ['-e', '0'], folder: HOME, env: {}, size: { cols: 80, rows: 24 } });
      await program.ended;
    },
    // One that waits to be started again by itself is no sign that the runtime still works.
    alive: () => alive().filter((run) => !run.crashes || run.program).length,
    onGone(why) {
      // They have all ended, though nobody asked. As crashes they would hide the one thing that happened.
      for (const run of [...runs.values()]) {
        if (run.ended) continue;
        run.lost = true;
        finish(run, { state: 'stopped', why });
      }
      pages.clear();
      packages.forget();
      wentAt = restarts;
      tellGone(why);
    },
    onBack() {
      closeNotice?.();
      closeNotice = null;
      if (wentAt !== restarts) return;
      // It was only slow. What was declared ended has to be ended.
      for (const run of runs.values()) if (run.lost && run.program) sweep(run, restarts);
    },
  });

  function tellGone(why) {
    // The person may have dismissed it, and then tried something in vain.
    if (closeNotice && performance.now() - toldAt < 10 * tick) return;
    closeNotice?.();
    toldAt = performance.now();
    const at = os.files.state()?.at;
    const time = at ? new Date(at).getTime() : NaN;
    const loses = Number.isNaN(time)
      ? 'Nothing here has been saved yet, so files made since the start are lost.'
      : `The last save was ${ago(Date.now() - time)}. What changed since then is lost.`;
    const close = os.desktop.notice({
      text: `${why} ${loses} Restarting puts the saved files back and starts the same programs again.`,
      bad: true,
      button: 'Restart',
      press() {
        close?.();
        closeNotice = null;
        restart(true);
      },
    });
    closeNotice = close ?? null;
  }

  async function restart(unsaved) {
    try {
      await os.starting.restart({ unsaved });
    } catch (error) {
      const close = os.desktop.notice({
        text: unsaved ? `The runtime could not be restarted. ${error.message}` : `The files could not be saved, so the runtime was not restarted. ${error.message} Restarting without saving loses what changed since the last save.`,
        bad: true,
        button: unsaved ? 'Try again' : 'Restart without saving',
        press() {
          close?.();
          restart(true);
        },
      });
    }
  }

  // ---- Pages

  const pages = createPages({
    runs: () => [...runs.values()],
    onOpen(run, page) {
      const wanted = links.find(({ sign, at }) => sign.port === page.port && Date.now() - at < LINK_WAIT);
      if (wanted) return void signIn(run, wanted.sign);
      run.served = true;
      const record = records.get('programs', run.id);
      change(run, { pages: [...(record?.pages ?? []), page] });
      if (!run.frozen) kept.change(run.id, { serving: true });
      // What a terminal serves says nothing about the next terminal.
      if (run.app !== TERMINAL && records.get('apps', run.app)?.serves !== true) records.change('apps', run.app, { serves: true });
    },
    onClose(run, port) {
      if (run.signIn?.port === port) endSignIn(run);
      const now = records.get('programs', run.id)?.pages ?? [];
      if (now.some((page) => page.port === port)) change(run, { pages: now.filter((page) => page.port !== port) });
      if (!run.frozen && !run.dying && !gone.gone && !run.ports.size) kept.change(run.id, { serving: false });
      if (!run.ports.size) run.quiet?.();
      tidy();
    },
  });

  const processes = createProcesses(os, {
    tick,
    runs: () => [...runs.values()].filter((run) => run.program && run.born === restarts),
    died(run) {
      // Its ports go with it, whether or not the runtime says so.
      for (const port of [...run.ports]) pages.drop(port);
      run.silent = true;
      ended(run);
    },
  });
  /** Something that it started may still be there, serving or not. */
  const leftBehind = (run) => Boolean(run.program && (run.ports.size || run.family?.size));

  // ---- Signing in from a program

  /** Links that lead to a sign-in, each with the port that it is to come back to. */
  let links = [];
  const signInListeners = new Set();
  const tellSignIn = (run) => { for (const fn of [...signInListeners]) fn({ program: run.id, signIn: run.signIn ?? null }); };

  /** That port isn't a page, so nobody else hears of it. */
  function signIn(run, sign) {
    links = links.filter((one) => one.sign !== sign);
    run.signIn = { ...sign };
    const state = stateOf(sign.address);
    if (state) os.permissions?.hideForNow?.(state);
    const lastStep = lastStepAt(sign.site);
    if (lastStep) {
      // Whether our server can help with it. The person hears it before they sign in.
      run.signIn.lastStep = { ...lastStep, relay: null };
      run.relayHosts = null; // until our server has answered
      run.signIn.lastStep.relay = throughOurs(lastStep.host, null);
      os.starting?.relay?.().then((hosts) => {
        if (run.signIn?.address !== sign.address) return;
        run.relayHosts = hosts;
        learnMore(run, sign, { lastStep: { ...lastStep, relay: throughOurs(lastStep.host, hosts) } });
      }, ignore);
    }
    // It has shown no page, whatever an earlier version took for one.
    if (!run.served && records.get('apps', run.app)?.serves) records.change('apps', run.app, { serves: false });
    tellSignIn(run);
    lookForPrinted(run); // it may be there already
  }
  /**
   * Whether what is sent to `host` goes through our server: `null` as long as its `hosts` aren't known. The person's
   * sites count over what the server reaches, so with None, and for one that they left out, it is `false` at once.
   */
  function throughOurs(host, hosts) {
    const { choice, except } = os.permissions?.sites?.state?.() ?? {};
    if (choice === 'none' || (choice === 'except' && except?.includes(host))) return false;
    return hosts ? hosts.includes(host) : null;
  }
  /** The sites count at once, also for a strip that is there. It is told even if `relay` stays, because why may not. */
  function sitesChanged() {
    for (const run of runs.values()) {
      const lastStep = run.signIn?.lastStep;
      if (lastStep) learnMore(run, run.signIn, { lastStep: { ...lastStep, relay: throughOurs(lastStep.host, run.relayHosts) } });
    }
  }
  /** Something more is known about it, if it is still the same one. */
  function learnMore(run, sign, more) {
    if (run.signIn?.address !== sign.address) return;
    run.signIn = { ...run.signIn, ...more };
    tellSignIn(run);
  }
  /** Looks for the address with a code in what the program has printed. It draws it in pieces, and again and again. */
  function lookForPrinted(run) {
    if (!run.signIn || run.signIn.withCode || run.lookingForPrinted) return;
    run.lookingForPrinted = setTimeout(() => {
      run.lookingForPrinted = null;
      const { signIn: sign } = run;
      if (!sign || sign.withCode) return;
      const withCode = printedAddress(plain(run.output.text().slice(-100_000)), sign.address);
      if (withCode) learnMore(run, sign, { withCode });
    }, 100);
  }
  /** As a person does it: pastes, sees it there, and presses Enter. An Enter that comes too soon is taken for a part of it. */
  async function pasteAndEnter(run, text) {
    const said = run.output.text().slice(-200_000);
    const marks = said.lastIndexOf('\x1b[?2004h') > said.lastIndexOf('\x1b[?2004l');
    const from = performance.now();
    await type(run.id, marks ? `\x1b[200~${text}\x1b[201~` : text);
    while (!run.ended) {
      await sleep(50);
      const [passed, quiet] = [performance.now() - from, performance.now() - Math.max(run.heardAt ?? 0, from)];
      if (passed > NOT_DRAWN || (run.heardAt > from && quiet > DRAWN)) break;
    }
    // On a busy computer it may still take the Enter for a part of what was pasted. Then nothing happens, and it is
    // pressed again.
    for (let tries = 0; tries < 3 && !run.ended; tries += 1) {
      const pressed = performance.now();
      await type(run.id, '\r');
      while (!run.ended && performance.now() - pressed < NO_ANSWER && !(run.heardAt > pressed)) await sleep(50);
      if (run.heardAt > pressed) return;
    }
  }
  /** Whoever pastes the code into the terminal has done what the strip is for. */
  function lookForCode(run, keys) {
    if (!run.signIn?.withCode) return;
    run.typedCode = `${run.typedCode ?? ''}${keys}`.slice(-5000);
    if (!keys.includes('\r')) return;
    const line = run.typedCode.replace(/\x1b\[20[01]~/g, '').trim();
    run.typedCode = '';
    if (line.length >= 8 && !/\s/.test(line)) { hideCode(line); endSignIn(run); }
  }
  const hideCode = (code) => { for (const part of code.split('#')) os.permissions?.hideForNow?.(part); };
  function endSignIn(run) {
    if (!run.signIn) return;
    run.signIn = null;
    tellSignIn(run);
  }
  function heardLink(address) {
    const sign = signInAt(address);
    if (!sign) return;
    links = [...links.filter(({ at }) => Date.now() - at < LINK_WAIT), { sign, at: Date.now() }];
    const run = pages.owner(sign.port);
    if (!run) return; // the port may still come
    // It was taken for a page, because the link came late.
    const now = records.get('programs', run.id)?.pages ?? [];
    if (now.some((page) => page.port === sign.port)) {
      const others = now.filter((page) => page.port !== sign.port);
      change(run, { pages: others });
      if (!others.length) {
        run.served = false;
        kept.change(run.id, { serving: false });
      }
    }
    signIn(run, sign);
  }

  /**
   * Brings the person back who has signed in. A code is typed into the terminal, as if it had been pasted there. For an
   * address where their browser found nobody, the program is asked from inside.
   */
  async function finishSignIn(id, text) {
    const run = runs.get(id);
    const sign = run?.signIn;
    if (!sign) throw fail('ended', 'It isn’t waiting for a sign-in any more.');
    let url;
    try { url = readBack(text, sign.port); } catch (error) {
      if (!sign.withCode) throw error;
      const code = readCode(text, stateOf(sign.address));
      hideCode(code);
      await pasteAndEnter(run, code);
      endSignIn(run);
      return;
    }
    // The program may print what it is given.
    for (const name of ['code', 'state']) {
      const value = url.searchParams.get(name);
      if (value) os.permissions?.hideForNow?.(value);
    }
    const answer = await gone.guard(askProgram(os, url));
    if (answer.error) throw fail('failed', `${nameOf(run)} didn’t answer. It may have stopped waiting. Start the sign-in again there.`);
    if (answer.status >= 400) {
      const said = inWords(answer, url);
      throw fail('failed', `${nameOf(run)} didn’t accept it. It answered${said ? `: ${said}` : ` with error ${answer.status}`}`);
    }
  }

  // ---- Starting

  /** `npm install -g` and every `npx` need their folder, and `tmux` needs somebody who hears it. */
  function prepare() {
    prepared ??= Promise.all([...['lib', 'bin'].map((name) => os.runtime.files.makeFolder(`${GLOBAL}/${name}`)), tmux.listen()]).catch(() => { prepared = null; });
    return prepared;
  }

  const noFolder = (folder) => `There is no folder \`${folder}\`.`;

  /** Looked at beforehand, because a shell in a folder that isn't there just ends. The runtime sees only the home folder. */
  async function checkFolder(folder) {
    if (!`${folder}/`.startsWith(`${HOME}/`)) return;
    try {
      await gone.guard(os.runtime.files.list(folder));
    } catch (error) {
      if (error.code === 'ENOENT') throw fail('not_found', noFolder(folder));
      if (error.code === 'ENOTDIR') throw fail('bad_input', `\`${folder}\` is a file and not a folder.`);
      if (gone.gone) throw error;
    }
  }

  function freePort() {
    while (pages.isOpen(nextPort)) nextPort += 1;
    nextPort += 1;
    return nextPort - 1;
  }

  /**
   * @param {string} app
   * @param {{ args?: string[], folder?: string, line?: string, instead?: string }} [wish]
   * @param {Promise<void>} [before] what has to end first
   * @param {{ name: string }} [session] for what `tmux` asked for. Its line is ours, and stays out of the records.
   */
  function start(app, { args, folder, line, instead } = {}, before = undefined, session = undefined) {
    if (!records.get('apps', app)) throw fail('not_found', `There is no app called \`${app}\`. There are: ${names(records.all('apps').map(({ id }) => id))}.`);
    const wish = { ...(args?.length && { args: [...args] }), ...(folder && { folder }), ...(line !== undefined && line !== null && { line }) };
    const made = records.add('programs', { app, state: 'starting', asked: false, since: Date.now(), pages: [], ...(session && { opened: session.page ? 'page' : 'terminal' }), ...(wish.line !== undefined && !session && { line: wish.line }) });
    const id = typeof made === 'object' ? made.id : made;
    const end = later();
    const settled = later();
    const run = {
      id, app, wish, line: wish.line, session, program: null, port: freePort(), ports: new Set(),
      asked: false, ended: false, served: false, family: new Map(), frozen: false, dying: false, waitedFor: 0, stoppedAt: 0,
      begun: performance.now(), size: { cols: 80, rows: 24 }, output: createOutput(),
      typing: createTyping(),
      /** Done when it has ended, and its record says so. */
      end: end.promise, hasEnded: end.resolve,
      /** Done when it is alive, has failed or waits for the person. */
      settled: settled.promise, settle: settled.resolve,
    };
    runs.set(id, run);
    kept.add(id, { ...(wish.args && { args: wish.args }), ...(folder && { folder }), ...(session && { session: true }), alive: true, serving: false });
    // The window's title, until the program gives its terminal another.
    if (session) run.output.add(`\x1b]0;${session.name}\x07`);
    const window = os.desktop.open({ program: id }, { instead });
    launch(run, before);
    return { program: id, window };
  }

  async function launch(run, before) {
    let what;
    try {
      await before;
      if (run.ended) return;
      if (!records.get('apps', run.app)) throw fail('not_found', 'Its app is not installed any more.');
      const settings = await os.permissions.env(run.app, run.id);
      if (run.ended) return;
      if (records.get('programs', run.id)?.state === 'waiting') change(run, { state: 'starting' });
      await gone.guard(prepare());
      if (run.ended) return;
      await packages.before(run, gone.guard);
      if (run.ended) return;
      // Read afresh, because its settings can change while the person thinks about a question.
      const app = records.get('apps', run.app);
      if (!app) throw fail('not_found', 'Its app is not installed any more.');
      what = whatToRun(app, run.wish, settings, run.port);
      run.command = what.command;
      await checkFolder(what.folder);
      if (run.ended) return;
      if (what.command === 'shell' && run.line === undefined) packages.note(run, what.folder);
      run.launching = true;
      const { size } = run;
      const program = await gone.guard(os.runtime.run({ ...what, size, record: run.id }));
      if (run.ended) {
        // Everything was given up meanwhile.
        program.force?.()?.catch?.(ignore);
        return;
      }
      attach(run, program, size);
    } catch (error) {
      if (run.ended) return;
      // Somebody said "Not now", which is no crash.
      if (error.code === 'not_allowed' || run.asked) finish(run, { state: 'stopped', why: run.asked ? undefined : error.message });
      else finish(run, { state: 'crashed', why: error.code === 'ENOENT' && what ? noFolder(what.folder) : error.message, notFetched: error.notFetched });
    }
  }

  function attach(run, program, size) {
    run.program = program;
    run.born = restarts;
    program.ended.then((result) => ended(run, result?.code), () => ended(run));
    // Page: files.md, "Coming back". What it left behind may serve on, but the line has ended and is never run again.
    if (run.line !== undefined) program.itself?.then(() => { if (!run.frozen && !gone.gone) kept.change(run.id, { alive: false }); }, ignore);
    processes.watch();
    program.onOutput((text) => {
      run.heardAt = performance.now();
      if (run.session) run.session.printed = Date.now();
      run.output.add(text);
      lookForPrinted(run);
      run.typing.heard();
    });
    if (run.size !== size) resizeNow(run);
    if (run.asked) {
      // It was stopped before it was alive.
      run.ask();
      return;
    }
    change(run, { state: 'running' });
    log(run, `Started ${nameOf(run)}`);
    run.typing.open((text) => { Promise.resolve(program.write(text)).catch(ignore); });
    run.settle();
  }

  // A question that stands in the way of a program makes it wait. One that a running program asks doesn't.
  function heardOfQuestion({ id, record }) {
    if (record) {
      const run = runs.get(record.for);
      if (!run || run.ended || run.asked || run.program || records.get('programs', run.id)?.state !== 'starting') return;
      run.question = id;
      change(run, { state: 'waiting' });
      run.settle();
      return;
    }
    const run = [...runs.values()].find(({ question }) => question === id);
    if (!run) return;
    run.question = undefined;
    if (!run.ended && records.get('programs', run.id)?.state === 'waiting') change(run, { state: 'starting' });
  }

  // ---- Ending

  /** Its last words can come after its end. */
  async function lastWords(run) {
    const from = performance.now();
    do await sleep(30); while (performance.now() - from < 300 && performance.now() - (run.heardAt ?? 0) < 30);
  }

  async function ended(run, given) {
    if (run.ended || run.dying) return;
    const code = typeof given === 'number' ? given : 1;
    // Ctrl+C counts as asking if the program ends of it. One that goes on may still crash an hour later.
    const interrupted = () => run.interruptedAt !== undefined && (code === 130 || endedAt - run.interruptedAt < patience);
    const endedAt = performance.now();
    const failed = code !== 0;
    if (!run.asked && !interrupted() && failed) {
      run.dying = true;
      const [everything] = await Promise.all([gone.crashed(), lastWords(run)]);
      if (everything || run.ended) return;
    } else if (run.waitedFor) await lastWords(run);
    if (run.ended) return;
    // Leaving a shell counts as asking, but one that fails before anybody typed wasn't left. A line whose exit code somebody is waiting for is no crash either.
    // One that died without a word wasn't left, and has no exit code.
    const isShell = run.line === undefined && run.command === 'shell' && (run.typed || !failed) && !run.silent;
    // 129 is a hang-up, which is how `tmux` ends a session.
    const asked = run.asked || isShell || interrupted() || Boolean(run.session && code === 129);
    const isCrash = failed && !asked && !run.waitedFor;
    const said = isCrash ? lastLines(plain(run.output.text().slice(-20000)), 40) : '';
    const why = !isCrash ? undefined : run.silent ? 'It died without a word.' : whyCrashed(code, said, run.line === undefined ? run.command : short(run.line));
    finish(run, { state: isCrash ? 'crashed' : 'stopped', exit: run.silent ? undefined : code, asked, why });
  }

  /** The one place where a program ends for everybody. */
  function finish(run, { state, exit, asked = run.asked, why, notFetched }) {
    if (run.ended) return;
    run.ended = true;
    run.dying = false;
    run.typing.close();
    packages.leave(run);
    // What it left behind may go on serving, but only if it ended well and nobody asked it to end.
    const servesOn = exit === 0 && !asked;
    change(run, { state, asked, ...(exit !== undefined && { exit }), ...(why && { why }), ...(notFetched && { not_fetched: true }), ...(!servesOn && { pages: [] }) });
    if (!run.frozen && !gone.gone) kept.change(run.id, { alive: false, serving: false });
    if (!run.served && run.program && !gone.gone && !(asked && performance.now() - run.begun < 10000) && records.get('apps', run.app)?.serves) {
      records.change('apps', run.app, { serves: false });
    }
    const name = nameOf(run);
    // Nothing is said about a session that its opener ends.
    if (run.quietly) { /* not even in Activity */ }
    else if (state === 'crashed') log(run, run.program ? `${name} crashed${exit === undefined ? '' : ` (code ${exit})`}${why ? `: ${why}` : ''}` : `${name} could not start: ${why}`);
    else {
      const say = () => log(run, asked || why ? `${name} stopped${why ? `: ${why}` : ''}` : `${name} finished${exit ? ` (code ${exit})` : ''}`);
      // `tmux kill-session` ends the session first, well, and asks for the window afterwards. So one that may have been
      // ended that way is spoken of a little later, if nobody has asked by then.
      if (run.session && !run.asked && (exit === 0 || exit === 129)) setTimeout(() => { if (!run.quietly) say(); }, CLOSE_WAIT);
      else say();
    }
    endSignIn(run);
    run.settle();
    run.hasEnded();
    if (state === 'crashed') againByItself(run);
    tidy();
  }

  /**
   * Crashes count from when the switch was turned on, so what was counted goes when it is off. The empty list stays,
   * because it also says of a run that it is one that was started again by itself.
   */
  function forgetCrashes(app) {
    if (records.get('apps', app)?.again === true) return;
    for (const run of runs.values()) if (run.app === app && run.crashes) run.crashes = [];
  }

  /**
   * "Start again after a crash", which is the person's `again` in the app's record. The new program takes the window at
   * once, so that no notice comes, and starts 2 seconds later. The third crash within a minute stays as it is. A line
   * given to `run` may be something that mustn't happen twice, and what another program opened is that program's to start.
   */
  function againByItself(run) {
    if (run.line !== undefined || run.session || records.get('apps', run.app)?.again !== true) return;
    const window = windowOf(run.id);
    if (window === undefined) return;
    const now = performance.now();
    const crashes = [...(run.crashes ?? []), now].filter((at) => now - at < 60 * tick);
    if (crashes.length >= 3) return;
    const { layer, size } = records.get('windows', window);
    const record = records.get('programs', run.id);
    const said = lastLines(plain(run.output.text().slice(-20000)), 10);
    const code = record?.exit === undefined ? '' : ` (code ${record.exit})`;
    const why = record?.why ? ` ${record.why}` : '';
    const line = `${nameOf(run)} crashed${code}.${why} It is started again by itself.`;
    const { program } = start(run.app, { ...run.wish, instead: window }, sleep(2 * tick));
    // Nobody asked for it just now, so the window stays where it was, also a minimised one.
    records.change('windows', window, { layer, size });
    const next = runs.get(program);
    next.crashes = crashes;
    run.next = program;
    next.output.add(`${said ? `${said.replaceAll('\n', '\r\n')}\r\n` : ''}${line}\r\n`);
  }

  /** What a program printed goes when it has ended and its window has gone. */
  function tidy() {
    for (const run of runs.values()) {
      if (!run.ended || run.tidied || windowOf(run.id) !== undefined) continue;
      run.tidied = true;
      run.output.drop();
      if (leftBehind(run) && !run.asked && !gone.gone) {
        run.asked = true;
        askAll(run, restarts).catch(ignore);
      }
    }
  }

  // ---- Stopping

  let sweeping = Promise.resolve();
  /** Ends what an ended program may have left behind. One at a time and never during a save, or the tab may go down. */
  function sweep(run, when) {
    sweeping = sweeping.then(async () => {
      for (let n = 0; n < 60 && os.files.state()?.saved === 'saving'; n += 1) await sleep(500);
      if (when !== restarts || gone.gone) return;
      await Promise.race([run.program.force(), sleep(afterForce)]);
      // What it can't reach any more, because the one in between has ended.
      await processes.reap(run);
    }).catch(ignore);
  }

  /** Asks the program and all it started, gives them the same few seconds, and then forces what is left. */
  async function askAll(run, when) {
    // Before anything ends, while it can still be told what belongs to it.
    await processes.look();
    const until = performance.now() + patience;
    const { program } = run;
    const asking = Promise.resolve().then(() => program.ask()).catch(ignore);
    const quiet = new Promise((resolve) => {
      run.quiet = resolve;
      if (!run.ports.size) resolve();
    });
    const all = Promise.all([run.end, asking, quiet]).then(() => true);
    if (await Promise.race([all, sleep(patience)])) {
      // A server in a terminal can outlive its shell without holding a port.
      if (when === restarts && !run.frozen) setTimeout(() => sweep(run, when), Math.max(0, until - performance.now()));
      return;
    }
    if (gone.gone) return;
    Promise.resolve().then(() => program.force()).catch(ignore);
    await Promise.race([Promise.all([run.end, quiet]), sleep(run.ended ? 1000 : afterForce)]);
    const left = when === restarts && await processes.reap(run);
    if (run.ended && !left) return;
    // Nobody can end it, so from now on it counts as stopped, and nothing waits for it any more.
    const why = 'It didn’t react, not even to being forced, and may still take memory.';
    if (!run.frozen) finish(run, { state: 'stopped', asked: true, why });
    throw fail('failed', `${nameOf(run)} did not stop, although it was forced to.`);
  }

  /** @param {boolean} [frozen] the runtime goes with it, so it is remembered as alive */
  function stopRun(run, frozen = false) {
    run.stopping ??= (async () => {
      run.asked = true;
      if (!frozen) kept.change(run.id, { alive: false, serving: false });
      if (!run.program && !run.launching) {
        finish(run, { state: 'stopped' });
        return;
      }
      change(run, { state: 'stopping', asked: true });
      if (!run.program) {
        // The runtime has been told to start it, so it has to be alive before it can be asked.
        await Promise.race([new Promise((resolve) => { run.ask = resolve; }), run.end]);
        if (run.ended) return;
      }
      await askAll(run, restarts);
    })();
    return run.stopping;
  }

  async function stop(id) {
    const run = runs.get(id);
    if (!run) {
      // From before a reload: it ended with the page.
      if (records.get('programs', id)) return;
      throw noProgram(id);
    }
    if (run.ended) {
      if (run.stopping) await run.stopping.catch(ignore);
      else if (leftBehind(run)) await (run.stopping = askAll(run, restarts));
      return;
    }
    const again = run.stopping;
    try {
      await stopRun(run);
    } catch (error) {
      if (!again) {
        const window = windowOf(id);
        const title = (window !== undefined && os.desktop.title(window)) || nameOf(run);
        const close = os.desktop.notice({
          text: `${title} did not stop, although it was forced to. It may still take memory. Its app can be started again all the same. Restarting the runtime stops every program, saves the files and starts the programs again.`,
          bad: true,
          button: 'Restart the runtime',
          press() {
            close?.();
            restart(false);
          },
        });
      }
      throw error;
    }
  }

  async function stopAll() {
    restarts += 1;
    prepared = null;
    packages.forget();
    endSessions();
    const left = [...runs.values()].filter((run) => !run.ended || leftBehind(run));
    for (const run of left) if (!run.ended && !run.stopping) run.frozen = true;
    if (!gone.gone) {
      const all = left.map((run) => (run.ended ? askAll(run, -1) : stopRun(run, run.frozen)).catch(ignore));
      let over = false;
      const died = new Promise((resolve) => {
        const look = setInterval(() => {
          if (gone.gone || over) {
            clearInterval(look);
            resolve();
          }
        }, 250);
      });
      await Promise.race([Promise.all(all), sleep(patience + afterForce + 1000), died]);
      over = true;
    }
    // The runtime goes next, and whatever is left goes with it.
    for (const run of left) finish(run, { state: 'stopped', asked: true });
  }

  const noProgram = (id) => {
    const there = alive().map((run) => `\`${run.id}\` (${nameOf(run)})`);
    return fail('not_found', `There is no program called \`${id}\`. ${there.length ? `Alive are: ${there.join(', ')}.` : 'None is alive now.'}`);
  };

  // ---- What is running

  /** The runtime's figures, with each process under the program that it belongs to: its own, or that of one above it. */
  async function figures() {
    // Activity looks every few seconds. That is nobody trying something in vain, so it brings no notice back.
    if (gone.gone) throw fail('failed', gone.reason);
    const all = await gone.guard(os.runtime.figures());
    // A new runtime counts its processes afresh, so those of an older one say nothing.
    const own = new Map([...runs.values()]
      .filter((run) => run.program && run.born === restarts && records.get('programs', run.id))
      .map((run) => [run.program.pid, run.id]));
    const parents = new Map(all.programs.map(({ pid, parent }) => [pid, parent]));
    function belongs(pid) {
      for (const seen = new Set(); pid !== undefined && pid !== null && !seen.has(pid); pid = parents.get(pid)) {
        if (own.has(pid)) return own.get(pid);
        seen.add(pid);
      }
      return null;
    }
    return { ...all, programs: all.programs.map((one) => ({ ...one, program: belongs(one.pid) })) };
  }

  // ---- Requests that got no answer

  /** The line in Activity. Desktop puts the button on it, and knows a site that refuses by these words. */
  function noAnswer({ host, program, why }) {
    const run = program ? [...runs.values()].find((one) => one.program === program) : undefined;
    // A backtick marks an address in such a line, so a command line brings none of its own.
    const name = run ? nameOf(run).replaceAll('`', '\'') : 'A program';
    const what = why === 'refuses' ? 'That site refuses web pages.' : 'That site isn’t there.';
    records.log({ type: 'site', text: `${name} couldn’t reach \`${host}\`. ${what}`, ...(run && { app: run.app, program: run.id }), site: host });
  }

  // ---- What `tmux` and `open` ask for

  /** The window that is in front of all others. */
  const frontWindow = () => records.all('windows').filter(({ size }) => size !== 'minimised').reduce((best, one) => (!best || (one.layer ?? 0) > (best.layer ?? 0) ? one : best), null);

  /** `os.desktop.open` puts a new window in front, so it is moved behind what was there. */
  function putBehind(id, front) {
    if (!front || front.id === id) return;
    const layer = records.get('windows', id)?.layer ?? 0;
    records.change('windows', front.id, { layer });
    records.change('windows', id, { layer: layer - 0.5 });
  }

  function sessionOf(id) {
    const run = runs.get(id);
    if (!run?.session || run.session.over) throw fail('not_found', `No session has the program \`${id}\`.`);
    return run;
  }

  const tmux = createTmux(os, {
    /** `front` is what our command `open` says: somebody wants to see it. */
    open({ line, folder, title, front: wanted }) {
      if (typeof line !== 'string' || !line) throw fail('bad_input', 'There is no line to run.');
      const name = String(title ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, '') || 'tmux';
      const front = frontWindow();
      const { program, window } = start(TERMINAL, { line, folder }, undefined, { name, printed: Date.now(), page: wanted === true });
      if (wanted !== true) putBehind(window, front);
      return { program };
    },
    /** For our command `open`: the Files screen at a file or folder, in front. */
    show({ path }) {
      if (typeof path !== 'string' || !path) throw fail('bad_input', 'There is nothing to show.');
      // One that is there is only brought up and told where to go. Another `about` would draw it afresh.
      const there = records.all('windows').some(({ shows }) => shows.screen === 'files');
      os.desktop.open({ screen: 'files', ...(!there && { about: path }) });
      if (there) os.files.show(path);
      return {};
    },
    async screen({ program }) {
      const run = sessionOf(program);
      if (windowOf(run.id) === undefined) throw fail('not_found', 'Its window has been closed.');
      // Only a terminal knows what it shows, and Desktop has it. Asked as the person, so that nothing is marked as in use.
      const answer = await os.controls.do('read_terminal', { program: run.id, what: 'screen' }, { by: 'person' });
      if (!answer.ok) throw fail(answer.code, answer.message);
      return { text: answer.text };
    },
    stand() {
      const front = frontWindow()?.id;
      const there = [...runs.values()].filter((run) => run.session && !run.session.over && windowOf(run.id) !== undefined);
      return { programs: Object.fromEntries(there.map((run) => [run.id, { front: windowOf(run.id) === front, printed: run.session.printed }])) };
    },
    // Not by way of Controls, which would show a script as using the desktop.
    async type({ program, text }) {
      if (typeof text !== 'string') throw fail('bad_input', 'There is nothing to type.');
      const run = sessionOf(program);
      const gone = () => fail('ended', 'The program in that session has ended.');
      if (run.ended) throw gone();
      let went;
      await type(run.id, text, (queued) => { went = queued; });
      if (!await went) throw gone();
      return {};
    },
    async close({ program }) {
      const run = sessionOf(program);
      run.quietly = true;
      await stop(run.id);
      const window = windowOf(run.id);
      if (window !== undefined) os.desktop.close(window);
      return {};
    },
  });

  /** The runtime goes, and whoever opened a session finds none in the next one. */
  function endSessions() {
    tmux.deafen();
    for (const run of runs.values()) if (run.session) run.session.over = true;
  }

  // ---- Starting again

  function startAgain(id) {
    const old = runs.get(id);
    const record = records.get('programs', id);
    if (!old && !record) throw noProgram(id);
    // Pressing the button twice makes one new program.
    const next = old?.next && runs.get(old.next);
    if (next && !next.ended && windowOf(id) === undefined) return { program: next.id, window: windowOf(next.id) };
    const { app } = old ?? record;
    // Only its opener knows what it was to do, and may have taken that away since.
    if (old?.session || kept.get(id)?.session) throw fail('ended', 'Another program opened this, through `tmux` or `open`. That program starts it again, if it is to run again.');
    if (!records.get('apps', app)) throw fail('not_found', `The app \`${app}\` is not installed any more, so this can't be started again.`);
    const known = old?.wish ?? { ...kept.get(id), line: record.line };
    // If the old one can't be ended, a notice says so, and the new one is started beside it.
    const before = (old && !old.ended ? stop(id) : old?.stopping)?.catch(ignore);
    const made = start(app, { args: known.args, folder: known.folder, line: known.line, instead: windowOf(id) }, before);
    if (old) old.next = made.program;
    // Its record was only there for its window.
    else {
      records.remove('programs', id);
      kept.filter((one) => one !== id);
    }
    return made;
  }

  async function bringBack({ start: startThem = true } = {}) {
    restarts += 1;
    prepared = null;
    // What was being fetched for the old programs was called off by `stopAll`. One that was started since goes on.
    endSessions();
    pages.clear();
    gone.reset();
    if (!startThem) kept.forget();
    kept.filter((id) => windowOf(id) !== undefined);
    const shown = records.all('windows')
      .filter(({ shows }) => shows?.program && (shows.port === undefined || shows.port === null))
      .sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
    const back = [];
    for (const { id: window, shows: { program: id } } of shown) {
      const run = runs.get(id);
      if (run && !run.ended) continue;
      // After a reload, what another program opened comes back neither as a program nor as a window.
      if (!run && records.get('programs', id)?.opened) {
        os.desktop.close(window);
        records.remove('programs', id);
        kept.filter((one) => one !== id);
        continue;
      }
      const was = kept.get(id);
      const line = records.get('programs', id)?.line;
      if (!was?.alive) continue;
      // Whoever opened it decides about that.
      if (was.session) {
        kept.change(id, { alive: false });
        continue;
      }
      // It may be something that mustn't happen twice.
      if (line !== undefined && line !== null && !was.serving) {
        kept.change(id, { alive: false });
        continue;
      }
      try {
        back.push(runs.get(startAgain(id).program).settled);
      } catch {
        // Its app has gone. The window stays and the others carry on.
        kept.change(id, { alive: false });
      }
    }
    await Promise.all(back);
  }

  // ---- What it says and is told

  /** @returns {object} the run, or fails if it isn't there or has ended */
  function aliveRun(id) {
    const run = runs.get(id);
    if (!run && !records.get('programs', id)) throw noProgram(id);
    if (!run || run.ended) throw fail('ended', 'That program has ended. It can be started again with `start_again`.');
    return run;
  }

  /** `fn` is called before anything typed, by whomever, goes into the queue. */
  const typeListeners = new Map();
  function onType(id, fn) {
    if (!typeListeners.has(id)) typeListeners.set(id, new Set());
    typeListeners.get(id).add(fn);
    return () => { const all = typeListeners.get(id); all?.delete(fn); if (!all?.size) typeListeners.delete(id); };
  }

  /** @param {(went: Promise<boolean>) => void} [queued] gets what the queue says of it: see typing.js */
  function type(id, text, queued) {
    const typed = (async () => {
      const run = aliveRun(id);
      touch(run);
      // A lone new line is the key Ctrl+J. In a longer text it is an Enter.
      const keys = text.length > 1 ? text.replace(/\r?\n/g, '\r') : text;
      if (keys.includes('\x03')) run.interruptedAt = performance.now();
      run.typed = true;
      for (const fn of typeListeners.get(id) ?? []) fn();
      const went = run.typing.type(keys);
      queued?.(went);
      lookForCode(run, keys);
    })();
    // Whoever passes on keys needn't look after each one.
    typed.catch(ignore);
    return typed;
  }

  function resizeNow(run) {
    return Promise.resolve(run.program.resize(run.size)).catch(ignore);
  }

  async function resize(id, { cols, rows }) {
    const run = runs.get(id);
    if (!run || run.ended || !(cols > 0 && rows > 0) || (run.size.cols === cols && run.size.rows === rows)) return;
    run.size = { cols, rows };
    if (run.program) await resizeNow(run);
  }

  /** Listens to the others. Only from `begin` on. */
  function begin() {
    os.runtime.onPort((news) => pages.heard(news));
    os.runtime.onLink?.((address) => heardLink(String(address)));
    os.runtime.onNoAnswer?.(noAnswer);
    os.permissions?.sites?.on?.(sitesChanged);
    records.on(({ kind, id, record }) => {
      if (kind === 'questions') heardOfQuestion({ id, record });
      if (kind === 'windows') windowsChanged();
      if (kind === 'apps') forgetCrashes(id);
    });
  }
  let looking = false;
  /** Once for all changes made together, because a window can be taken from one program and given to another. */
  function windowsChanged() {
    if (looking) return;
    looking = true;
    queueMicrotask(() => {
      looking = false;
      tidy();
      kept.filter((id) => !runs.get(id)?.ended || windowOf(id) !== undefined);
    });
  }

  return {
    begin, start, startAgain, stop, stopAll, bringBack, type, resize, checkFolder, windowOf, noProgram,
    get: (id) => runs.get(id),
    finishSignIn,
    figures,
    onType,
    onSignIn: (fn) => { signInListeners.add(fn); return () => signInListeners.delete(fn); },
    onOutput: (id, fn) => runs.get(id)?.output.on(fn) ?? ignore,
    text: (id) => plain(runs.get(id)?.output.text() ?? ''),
    guard: (promise) => gone.guard(promise),
  };
}
