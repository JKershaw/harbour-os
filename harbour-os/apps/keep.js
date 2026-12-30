// Built from canon/harbour-os/apps.md, "Keeping what runs": an app of a program that was started from a terminal.
// This is what is kept and how the app starts. The installer does the rest, as for any app that comes from a folder.

import { problem, sentence } from './errors.js';
import { missing } from './facts.js';
import { alivePrograms, readJson, stopped } from './folder.js';
import { imports } from './single.js';
import { APPS, HOME, nameFrom, readSource } from './source.js';
import { simpleWords, typedWords } from './words.js';
import { work } from './work.js';

const BASH = '/home/me/.harbour-os/bin/bash';
/** A shell that only waits for what it was given to run. */
const WRAPPER = /^(shell|(\S*\/)?(ba|da|z)?sh(\s+-[a-z]+)*|(\S*\/)?(ba|da|z)?sh\s+-[a-z]*c\b.*|(\S*\/)?node\s+\S*run-line\.cjs.*)$/s;

/** Whether a program was started from a terminal and still runs. */
export function canBeKept(os, id) {
  const record = os.records.get('programs', id);
  const app = record && os.records.get('apps', record.app);
  if (!app || !alivePrograms(os, app.id).some((one) => one.id === id)) return false;
  return app.start.command === 'shell' || (record.line !== undefined && record.line !== null);
}

/** The command as somebody would type it: without the full path of `node` and of `npm`. */
function plain(command) {
  return command.replace(/^\/\S*\/node(?=\s|$)/, 'node').replace(/^node\s+\/\S*\/(npm|npx)(-cli\.js)?(?=\s|$)/, '$1');
}

/**
 * The process that opened the page, if the runtime tells which one listens, and otherwise what the shell started.
 * @returns {{ command: string, folder: string }}
 */
export function processOf(figures, record) {
  const own = figures.filter((one) => one.program === record.id);
  const ports = (record.pages ?? []).map((page) => page.port);
  const listening = own.find((one) => ports.some((port) => one.port === port || one.ports?.includes(port)));
  if (listening) return listening;
  const pids = new Set(own.map((one) => one.pid));
  let level = own.filter((one) => !pids.has(one.parent));
  while (level.some((one) => WRAPPER.test(one.command))) {
    level = level.flatMap((one) => (WRAPPER.test(one.command) ? own.filter((child) => child.parent === one.pid) : [one]));
  }
  return level.sort((a, b) => b.since - a.since)[0];
}

/** The file that a command starts: the first of its words that is a file, told from `folder`. */
async function fileOf(os, folder, command) {
  for (const word of typedWords(command)) {
    if (word.startsWith('-')) continue;
    const full = word.startsWith('/') ? word : `${folder}/${word.replace(/^(\.\/)+/, '')}`;
    if (!full.startsWith(`${HOME}/`) || full.split('/').includes('..')) continue;
    const cut = full.lastIndexOf('/');
    const there = await os.runtime.files.list(full.slice(0, cut)).catch(() => []);
    if (there.some((one) => one.name === full.slice(cut + 1) && !one.folder)) return full.slice(HOME.length + 1);
  }
  return null;
}

/** How a kept command is started: as words, or by the shell if only a shell can read it. */
export function startOf(line, folder) {
  const words = simpleWords(line);
  if (words) return { command: words[0], args: words.slice(1), folder };
  return { command: BASH, args: ['-c', line], folder };
}

/**
 * What the form is filled with, and what keeping goes by.
 * @param {string} id the program's
 * @param {string} [typed] the command, if somebody wants another one
 */
export async function lookAtProgram(os, id, typed) {
  if (!canBeKept(os, id)) {
    const known = os.records.get('programs', id);
    throw problem(known ? 'bad_input' : 'not_found', known
      ? 'Only a program that was started from a terminal and still runs can be kept as an app.'
      : `There is no program called “${id}”.`);
  }
  const record = os.records.get('programs', id);
  const { programs } = await os.programs.figures();
  const found = processOf(programs, record);
  if (!found) throw problem('failed', 'Nothing is running in that terminal any more.');
  const folder = found.folder.replace(/\/+$/, '');
  if (folder !== HOME && !folder.startsWith(`${HOME}/`)) throw problem('failed', `It was started in ${folder}. Only what lies inside ${HOME} can be kept.`);
  if (folder === APPS) throw problem('failed', `It was started in ${APPS}, where all apps are. Start it in its own folder.`);
  const command = String(typed ?? '').trim() || plain(found.command);
  const home = folder === HOME;
  const file = home ? await fileOf(os, HOME, command) : null;
  if (home && !file) throw problem('failed', `It was started in the home folder, which can’t be kept as a whole, and “${command}” starts no file of yours. Put it in a folder of its own and start it there.`);
  const pkg = home ? null : await readJson(os, `${folder}/package.json`);
  const name = home ? nameFrom(file.split('/').at(-1).replace(/\.\w+$/, ''))
    : (typeof pkg?.harbour?.name === 'string' && pkg.harbour.name) || nameFrom(pkg?.name || folder.split('/').at(-1));
  return { program: id, folder, home, file, command, name, pkg };
}

/** How large it is, the pictures that could be its icon, and in the home folder what else can be ticked. */
export async function measure(os, found) {
  const { folder, home, file, pkg } = found;
  return work(os, { kind: 'measure', folder, only: home ? file : null, modules: !home && !pkg });
}

/**
 * @param {object} os
 * @param {{ install: Function }} installer
 * @param {Function} sayInstalled
 */
export function createKeeper(os, installer) {
  /** The source that each program was kept as, so that whoever asks again hears how it went. */
  const sources = new Map();

  /**
   * @param {{ program: string, name?: string, command?: string, icon?: string, also?: string[], window?: string, seconds?: number }} input
   * @returns {Promise<{ app: string, note?: string }>}
   */
  async function keep({ program, name, command, icon, also = [], window, seconds }, from = { by: 'person' }, signal) {
    const known = sources.get(program);
    if (known && !canBeKept(os, program)) {
      const app = os.records.all('apps').find((one) => one.source === known);
      // Kept already, and nothing to wait for: installing it once more would only start it again.
      if (app && !installer.get(readSource(known).key)) return { app: app.id };
      return installer.install({ source: known, seconds }, from, signal);
    }
    const found = await lookAtProgram(os, program, command);
    const source = `file:${found.home ? `${HOME}/${found.file}` : found.folder}`;
    sources.set(program, source);
    const kept = {
      command: found.command,
      // Where it was, for what the command names by its full path.
      was: found.home ? `${HOME}/${found.file}` : found.folder,
      single: found.home,
      name: String(name ?? '').trim().slice(0, 60) || found.name,
      icon: icon || undefined,
      also: found.home ? also.filter((one) => !one.split('/').includes('..') && one !== found.file) : [],
    };
    const after = (app) => move(program, app, window);
    return installer.install({ source, seconds }, from, signal, { kept, after });
  }

  /** The app starts in the window that the program was in. The program ends first, because both would want its port. */
  async function move(program, id, asked) {
    const there = (window) => os.records.all('windows').some((one) => one.id === window);
    const windows = os.records.all('windows').filter((one) => one.shows.program === program);
    const window = asked && there(asked) ? asked : (windows.find((one) => !one.shows.port) ?? windows[0])?.id;
    try {
      if (os.records.get('programs', program)) await stopped(os, program);
      const app = os.records.get('apps', id);
      // One that lacks a setting opens on its settings.
      if (missing(app).length) await os.controls.do('open', { app: id }, { by: 'person' });
      else await os.programs.start(id, window && there(window) ? { instead: window } : {});
      os.desktop.notice({ text: 'Kept. It is in your apps now.' });
    } catch (error) {
      os.desktop.notice({ text: `It is in your apps now, but couldn’t be started from there. ${sentence(error)}`, bad: true });
    }
  }

  return { keep };
}

/** The dependencies of a single file that was kept, by what it imports. */
export function needsOf(text) {
  return Object.fromEntries(imports(text).packages.map((one) => [one, 'latest']));
}
