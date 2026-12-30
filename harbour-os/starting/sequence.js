// Built from canon/parts.md, "Starting and restarting", and canon/harbour-os/starting.md: what happens in which order.
// It touches neither the screen nor the runtime itself, so that it can be tried in plain Node.
import { words } from './failure.js';

/** The longest waits. Runtime gives up by itself after 30 seconds, so the first is only there in case it doesn't. */
export const LIMITS = { runtime: 35_000, stopAll: 20_000, unsaved: 15_000, stop: 10_000, alive: 3_000, bringBack: 120_000 };

export function limit(promise, ms, message = 'It took too long.') {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(message), { code: 'timed_out' })), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * @param {object} os the parts
 * @param {{ say(sentence: string): void, ready(value: boolean): void, putCommands(): Promise<void>,
 *   fail(failure: { phase: string, error: Error, took: number, copy: null | (() => Promise<any>) }): void,
 *   step?(name: string): void, atStack?: boolean }} hooks `atStack` is for the page at `/stack`, where Welcome doesn't
 *   open. `copy` hands the person their work, where enough of it has been read for that.
 */
export function createSequence(os, hooks, limits = LIMITS) {
  let phase = 'lock';
  let since = Date.now();
  let started = false;
  let broken = false;
  let saving = false;
  let restarting = null;
  // What has been read, which decides whether a copy can be taken when the rest fails.
  let filesIn = false;
  let recordsIn = false;
  /** Counts the restarts, so that what an earlier start still had to do is left alone. */
  let round = 0;

  const step = (name, sentence) => {
    phase = name;
    since = Date.now();
    hooks.step?.(name);
    if (sentence) hooks.say(sentence);
  };
  const report = (error) => {
    broken = true;
    hooks.fail({ phase, error, took: Date.now() - since, copy: filesIn ? copy : null });
  };

  async function loadRecords() {
    const read = await os.files.loadRecords();
    recordsIn = true;
    return read;
  }
  /** A copy without the windows and apps would be half a one, so they are read first if they weren't. */
  async function copy() {
    if (!recordsIn) await loadRecords();
    return os.files.workspaces.download();
  }

  async function runtimeAndFiles() {
    step('runtime', 'Getting ready');
    await limit(os.runtime.start({ name: 'me', onStage: (sentence) => hooks.say(sentence) }), limits.runtime, 'The runtime didn’t answer within 30 seconds.');
    step('files', 'Bringing back your files');
    await os.files.loadFiles();
    filesIn = true;
    step('commands', 'Putting the commands in place');
    await hooks.putCommands();
  }

  async function programsAndSaving(start) {
    // The programs start with the desktop already usable.
    step('programs', 'Starting what was open');
    const mine = round;
    let late = false;
    try {
      // Saving waits for them, so that half a desktop never replaces a whole one, but not for ever.
      await limit(os.programs.bringBack({ start }), limits.bringBack);
    } catch (error) {
      late = error.code === 'timed_out';
      console.error(error);
    }
    // A restart has taken over, and begins saving when its own files are back.
    if (mine !== round) return;
    hooks.say('Ready');
    if (late) console.warn('The programs are slow to come back. Saving begins anyway.');
    await beginSaving();
  }

  async function beginSaving() {
    if (saving) return;
    try {
      await os.files.startSaving();
    } catch (error) {
      console.error(error);
      os.desktop.notice({ text: `Your work isn’t being saved. ${error.message}`, bad: true });
    }
    saving = true;
  }

  /** @returns {Promise<boolean>} whether there is a working desktop */
  async function start() {
    try {
      step('lock', 'Opening your workspace');
      await os.files.lock();
      await runtimeAndFiles();
      step('records', 'Bringing back your windows');
      const { welcome, strange } = await loadRecords();
      step('apps', 'Setting up your apps');
      await os.apps.setUp();
      started = true;
      hooks.ready(true);
      if (welcome && !hooks.atStack) os.desktop.open({ screen: 'welcome' });
      // Programs out of a file that may be somebody else's don't start by themselves.
      await programsAndSaving(!strange);
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }

  async function again(unsaved) {
    round++;
    hooks.ready(false);
    step('stop', 'Stopping programs');
    await limit(os.programs.stopAll(), limits.stopAll).catch((error) => console.error(error));
    step('save', 'Saving your files');
    try {
      // Without the need to save, a runtime that has gone isn't waited for.
      await (unsaved ? limit(os.files.save(), limits.unsaved) : os.files.save());
    } catch (error) {
      if (!unsaved) {
        // Nothing is restarted. If the runtime still answers, the programs come back.
        const alive = await limit(os.runtime.files.list('/home/me'), limits.alive).then(() => true, () => false);
        hooks.ready(true);
        if (alive) await os.programs.bringBack({ start: true }).catch((e) => console.error(e));
        await beginSaving();
        throw error;
      }
      console.error(error);
    }
    try {
      step('halt', 'Stopping the runtime');
      filesIn = false;
      await limit(os.runtime.stop(), limits.stop).catch((error) => console.error(error));
      // `loadFiles` ends saving.
      saving = false;
      await runtimeAndFiles();
      step('apps', 'Setting up your apps');
      await os.apps.setUp();
      hooks.ready(true);
      await programsAndSaving(true);
    } catch (error) {
      report(error);
      throw Object.assign(new Error(`The runtime couldn’t be restarted. ${words(error)}`.trim()), { code: 'failed' });
    }
  }

  function restart({ unsaved = false } = {}) {
    if (!started) return Promise.reject(Object.assign(new Error('Harbour OS is still starting.'), { code: 'not_ready' }));
    restarting ??= again(unsaved).finally(() => {
      restarting = null;
    });
    return restarting;
  }

  /** Whether there may be work that closing the tab could lose: once the desktop can be used, and during a restart. */
  return { start, restart, atRisk: () => restarting !== null || (started && !broken) };
}
