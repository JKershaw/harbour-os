// Apps, with Store and Hello. Built from canon/harbour-os/apps.md and, for how it fits, canon/parts.md.
//
// It keeps nothing in the browser by itself. What it keeps is in the workspace:
// - `apps` in the records, as canon/harbour-os/things.md says
// - the value `kept-apps`: `{ ID: { key, settings, extraArgs } }`, for apps that were uninstalled but not their data
// - in each app's folder, `.harbour-app/app.json` with what the maker decides, and `.harbour-app/code.txt` with the paths of
//   its code. Everything else in the folder is the app's data

import { createCommands } from './commands.js';
import { LEAVE, noteGone, putBack, setUp } from './builtin.js';
import { bytes } from './dom.js';
import { problem, sentence } from './errors.js';
import { given, nativeOnly, readSites } from './facts.js';
import { alivePrograms, dropSecrets, folderOf, keep, stopped } from './folder.js';
import { storeIcon } from './icons.js';
import { createInstaller, oneAtATime } from './install.js';
import { canBeKept, createKeeper } from './keep.js';
import { howKept } from './kept-here.js';
import { createKeepForm } from './keep-form.js';
import { search } from './npm.js';
import { placesOf } from './places.js';
import { doom, list } from './list.js';
import { createProjects } from './projects.js';
import { tried } from './tried.js';
import { APPS } from './source.js';
import { drawStore } from './store.js';
import { typedWords } from './words.js';
import { work } from './work.js';

/** @param {object} os the desktop, with a place for each part */
export function create(os) {
  const queue = oneAtATime();
  const installer = createInstaller(os, queue);
  const projects = createProjects(os, queue, installer);
  const commands = createCommands(os);
  const keeper = createKeeper(os, installer);
  const keepForm = createKeepForm(os, keeper, installer);
  /** What a search found out besides what `find` answers: by source, `{ native, sites }`. For the Store. */
  const known = new Map();

  function appOf(id) {
    const app = os.records.get('apps', id);
    if (app) return app;
    const all = os.records.all('apps').map((one) => `“${one.id}”`).join(', ');
    throw problem('not_found', `There is no app called “${id}”. There are: ${all}.`);
  }

  async function find({ words }, from, signal) {
    const text = String(words ?? '').trim();
    if (!text) throw problem('bad_input', 'Say in words what to search npm for, such as “markdown slides”.');
    const found = await search(text, signal);
    for (const { item, record } of found) known.set(item.source, { native: record && nativeOnly(record), sites: readSites(record?.harbour?.sites) });
    return { items: found.map(({ item }) => item) };
  }

  async function uninstall({ app: id, keep_data: keepData }, from) {
    const app = appOf(id);
    const cameWithUs = app.source === 'built-in';
    if (cameWithUs && !LEAVE.includes(id)) throw problem('not_allowed', `${app.name} belongs to Harbour OS and can’t be uninstalled.`);
    const withData = keepData === false;
    return queue(async () => {
      if (!os.records.get('apps', id)) return {};
      for (const program of alivePrograms(os, id)) await stopped(os, program.id);
      const theirs = new Set(os.records.all('programs').filter((one) => one.app === id).map((one) => one.id));
      for (const { id: window, shows } of os.records.all('windows')) if (shows.program && theirs.has(shows.program)) await os.desktop.close(window);
      const places = withData ? await placesOf(os, app) : [];
      const { left } = await work(os, { kind: 'remove', folder: folderOf(id), data: withData, places, old: `${APPS}/.old-${id}` });
      const last = os.records.get('apps', id) ?? app;
      if (withData) await dropSecrets(os, last);
      else keep(os, last);
      if (cameWithUs) noteGone(os, id, true);
      os.records.remove('apps', id);
      os.records.log({ type: 'install', app: id, from, text: `Uninstalled ${app.name}${withData ? left.length ? `, but couldn’t delete ${left.join(', ')}` : ' and deleted its data' : '. Its data and settings were kept'}` });
      if (left.length) throw problem('failed', `${app.name} is uninstalled, but not all of its data could be deleted. This is still there: ${left.map((path) => `\`${path}\``).join(', ')}.`);
      return {};
      // Its commands are gone by the time that somebody hears that it is.
    }).finally(() => commands.sync());
  }

  /**
   * @param {string} id
   * @param {{ settings?: object, extraArgs?: string[] | string }} what a setting that is `null` or empty is taken away
   * @returns {Promise<string[]>} the ids of the programs that run with the old ones, and need starting again
   */
  async function change(id, { settings, extraArgs } = {}) {
    const app = appOf(id);
    const fields = {};
    let changed = false;
    if (settings) {
      const next = { ...app.settings };
      for (const [name, value] of Object.entries(settings)) {
        if (!/^[A-Za-z_]\w*$/.test(name)) throw problem('bad_input', `“${name}” can’t be the name of a setting. Use letters, digits and _.`);
        const place = `app:${id}:${name}`;
        const was = app.settings?.[name];
        const secret = Boolean(app.wants?.find((want) => want.name === name)?.secret || (was && typeof was === 'object'));
        if (value && typeof value === 'object') continue;
        if (!given(value)) {
          if (secret) await os.permissions.secrets.remove(place);
          delete next[name];
        } else if (secret) {
          await os.permissions.secrets.set(place, String(value));
          next[name] = { secret: true };
          changed = true;
        } else next[name] = String(value);
      }
      fields.settings = next;
    }
    if (extraArgs !== undefined && extraArgs !== null) fields.extraArgs = Array.isArray(extraArgs) ? extraArgs.map(String) : typedWords(String(extraArgs));
    for (const [name, value] of Object.entries(fields)) if (JSON.stringify(value) !== JSON.stringify(app[name])) changed = true;
    if (changed) os.records.change('apps', id, fields);
    const restart = !changed ? [] : alivePrograms(os, id).filter((program) => program.state !== 'waiting').map((program) => program.id);
    // Whoever takes it for `{ restart }` gets the same list.
    return Object.defineProperty(restart, 'restart', { value: restart, enumerable: false });
  }

  /** The one count of an app's room, in bytes, for its page and for the question before it goes. */
  async function roomOf(id) {
    const places = await placesOf(os, appOf(id));
    return { ...await queue(() => work(os, { kind: 'size', folder: folderOf(id), places })), places };
  }

  /** `built-in:ID` brings back one that came with Harbour OS. It is there in a second, so nobody has to watch it. */
  /** Its commands work as soon as it says that it is installed, and it says whether it could be kept as well. */
  async function finished(done) {
    await commands.sync();
    if (!done?.app) return done;
    const { kept, note } = await howKept(os, done.app);
    const notes = [done.note, note].filter(Boolean).join(' ');
    return { ...done, ...(kept !== undefined && { kept }), ...(notes && { note: notes }) };
  }

  async function install(input, from, signal) {
    // `program:ID` makes an app of what runs.
    const [, program] = /^program:(.*)$/.exec(input.source) ?? [];
    if (program !== undefined) {
      return finished(await keeper.keep({ program, name: input.name, command: input.command, seconds: input.seconds }, from, signal));
    }
    const [, id] = /^built-in:(.*)$/.exec(input.source) ?? [];
    if (id === undefined || id === doom.id) {
      return finished(await installer.install(input, from, signal));
    }
    await queue(() => putBack(os, id));
    await commands.sync();
    const { name } = appOf(id);
    os.records.log({ type: 'install', app: id, from, text: `Installed ${name}` });
    if (from?.by === 'person') sayInstalled(id, `${name} is installed.`);
    return { app: id };
  }
  /** Offers to open what has just been installed. Once it is open, or gone again, there is nothing left to offer. */
  function sayInstalled(id, text) {
    const end = os.desktop.notice({ text, button: `Open ${os.records.get('apps', id).name}`, press: () => os.controls.do('open', { app: id }, { by: 'person' }) });
    const before = new Set(alivePrograms(os, id).map((program) => program.id));
    const off = os.records.on(({ kind }) => {
      if (kind !== 'programs' && kind !== 'apps') return;
      if (os.records.get('apps', id) && alivePrograms(os, id).every((program) => before.has(program.id))) return;
      off();
      end?.();
    });
  }

  return {
    /** Our own list, for whoever needs to know which sites our apps use, or which of them is an AI. */
    list: () => [...list, doom].map(({ name, sites = [], good_for: good = [], signed_in: signed = [] }) => ({ name, sites: [...sites], good_for: [...good], signed_in: [...signed] })),
    /** What has been tried here: `tried.json`. */
    tried: () => tried.map((one) => ({ ...one })),
    /** Which app each command starts, and which others bring one of that name. */
    commands: () => commands.list(),
    prefer: (name, app) => commands.prefer(name, app),
    /** Puts in the built-in apps, and makes every record agree with its folder. */
    async setUp() {
      installer.stopAll();
      const { newerDoom } = await setUp(os);
      // It needs npm, which the desktop doesn't wait for.
      if (newerDoom) installer.renewDoom();
      await commands.start();
    },
    change,
    /** Makes an app of a program that was started from a terminal: `{ program, name, command, icon }` gives `{ app }`. */
    async keep(input) {
      const done = await keeper.keep({ ...input, seconds: 900 }, { by: 'person' });
      await commands.sync();
      return done;
    },
    /** Opens the form for that, for Desktop's menu and notice and for the command list. */
    keepForm,
    /** Whether a program was started from a terminal and still runs, so that it can be kept as an app. */
    canKeep: (program) => canBeKept(os, program),
    /** The version that an app could be updated to, or null. For its menu. */
    newer: (id) => installer.newer(appOf(id)),
    /** How much room an app takes, in words: `{ code, data, places }`, with `data` null when it has none. `places` are outside its folder. */
    async room(id) {
      const { code, data, places } = await roomOf(id);
      return { code: bytes(code), data: data ? bytes(data) : null, places };
    },
    begin() {
      const { controls, desktop } = os;
      controls.handle('find', find);
      controls.handle('install', install);
      controls.handle('uninstall', uninstall);
      projects.begin();
      let open = 0;
      const memory = { typed: '', results: null, dropped: new Map() };
      desktop.screen('store', {
        title: 'Store',
        about: 'Get more apps, and look after those you have',
        icon: storeIcon,
        draw(element, about) {
          open += 1;
          const end = drawStore({ os, installer, projects, known, roomOf, change, memory, commands }, element, about);
          return () => { open -= 1; end(); };
        },
      });
      // Whoever pressed Install hears how it ended.
      let working = new Map();
      const asked = new WeakSet();
      installer.on(() => {
        // One that waits for a script to be picked says so where it can be seen.
        for (const job of installer.all()) {
          if (!job.choice || open || asked.has(job.choice)) continue;
          asked.add(job.choice);
          desktop.notice({ text: `${job.name}: ${job.stage}`, button: 'Open the Store', press: () => controls.do('open', { screen: 'store' }, { by: 'person' }) });
        }
        const now = new Map(installer.all().map((job) => [job.key, job]));
        for (const [key, job] of working) {
          // What is kept of a program has its own words for how it ended.
          if (job.by !== 'person' || job.kept || now.get(key)?.state === 'working') continue;
          const failed = now.get(key);
          const app = job.source === doom.source ? os.records.get('apps', doom.id) : os.records.all('apps').find((one) => one.source === job.source);
          if (failed) {
            if (open) continue; // it stands in its line there
            desktop.notice({ text: `${job.name} couldn’t be ${job.update ? 'updated' : 'installed'}. ${sentence(failed.error)}`, bad: true, button: 'Open the Store', press: () => controls.do('open', { screen: 'store' }, { by: 'person' }) });
          } else if (app && !job.quiet) {
            // Also while the Store is open: the app leaves the line that was pressed, and is at the top, out of sight.
            sayInstalled(app.id, `${app.name} is ${job.update ? 'up to date' : 'installed'}.`);
            howKept(os, app.id).then(({ kept, note }) => { if (kept === false) desktop.notice({ text: `${app.name}: ${note}` }); }, () => {});
          }
        }
        working = new Map([...now].filter(([, job]) => job.state === 'working'));
      });
    },
  };
}
