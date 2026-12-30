// Built from canon/harbour-os/apps.md, "The store": getting an app, all of it or nothing.

import { doomFiles, isTheirs, noteGone } from './builtin.js';
import { bytes } from './dom.js';
import { problem, sentence } from './errors.js';
import { aboutApp, canStart, hostsOf, looksRight, nativeOnly, readSites, scriptInstead } from './facts.js';
import { alivePrograms, dropSecrets, factsText, folderOf, forget, stopped as endOf, inFolder, inHome, keptFor, factsIn, readJson, readText, writeRecord } from './folder.js';
import { lookAt } from './github.js';
import { needsOf, startOf } from './keep.js';
import { doom, entryFor } from './list.js';
import { packageRecord } from './npm.js';
import { forFile, forFolder } from './single.js';
import { APPS, DROPPED, HOME, idFrom, readSource } from './source.js';
import { findStart, library } from './start.js';
import { insteadOf } from './tried.js';
import { fetchPackage, readPackage } from './tgz.js';
import { work } from './work.js';

export const BUILT_IN = ['terminal', 'hello', 'sheep', 'notes', 'doom'];
const SHORT = 7;

/**
 * @typedef {object} Job one app being installed or updated
 * @property {string} key what it is about, without a version
 * @property {string} source
 * @property {string} name
 * @property {string} [id] once it is installed, or if it was
 * @property {string} icon SVG text, from our own list
 * @property {'working'|'failed'} state
 * @property {string} stage one line that says what is happening
 * @property {Error} [error]
 * @property {boolean} update
 * @property {boolean} [quiet] ended by the person, so nobody has to be told
 * @property {string} by who asked: `person`, or somebody else
 * @property {{ scripts: string[], suggested: string, picked: string, take: () => void }} [choice] while it waits for the
 *   person to say which of its scripts starts it
 * @property {string} [note] what is to be said of how it starts
 * @property {object} [kept] what the person kept of a program: `{ command, was, name, icon, also }`
 */

/** Does one thing after another, because each can take most of the tab's memory. */
export function oneAtATime() {
  let last = Promise.resolve();
  let waiting = 0;
  return async (fn, onWait) => {
    if (waiting) onWait?.();
    waiting += 1;
    const before = last;
    let done;
    last = new Promise((resolve) => { done = resolve; });
    await before;
    try {
      return await fn();
    } finally {
      waiting -= 1;
      done();
    }
  };
}

export function createInstaller(os, queue) {
  /** @type {Map<string, Job>} */
  const jobs = new Map();
  const listeners = new Set();
  /** What came of a job for somebody who had stopped waiting and hasn't heard yet. */
  const unheard = new Map();
  const tell = () => { for (const fn of [...listeners]) fn(); };

  const installed = (key) => key === doom.source
    ? os.records.all('apps').find((app) => app.id === doom.id && app.source === 'built-in')
    : os.records.all('apps').find((app) => app.source && app.source !== 'built-in' && readSource(app.source).key === key);

  /** A version in the source means that it stays there, except a tag such as `next`. */
  const wanted = (text) => {
    // Ours, and fetched like any other. `name` is what its folder is called.
    if (text === doom.source) return { source: { kind: 'own', name: doom.id, key: text, text }, entry: doom };
    const source = readSource(text);
    const entry = entryFor(source);
    return { source: entry && !source.version && source.kind === 'npm' ? readSource(entry.source) : source, entry };
  };

  /**
   * @param {{ source: string, seconds?: number }} input
   * @param {{ kept?: object, after?: (app: string) => Promise<void> }} [more] for a program that is kept as an app
   * @returns {Promise<{ app: string, note?: string }>}
   */
  async function install({ source: text, seconds = 120 }, from = {}, signal, more = {}) {
    const { source, entry } = wanted(text);
    const who = `${from.by}:${from.name ?? ''}|${source.key}`;
    let job = jobs.get(source.key);
    if (!job || job.state === 'failed') {
      const news = unheard.get(who);
      unheard.delete(who);
      if (news && Date.now() - news.at < 3_600_000) {
        if (news.error) throw news.error;
        if (os.records.get('apps', news.app)) return answered(news);
      }
      job = begin(source, entry, from, more);
    }
    // Here again, so it hears for itself.
    job.waiters.delete(who);
    let timer;
    const enough = new Promise((resolve) => { timer = setTimeout(resolve, Math.max(0, seconds) * 1000, 'time'); });
    let left;
    const aborted = new Promise((resolve) => {
      left = () => resolve('left');
      if (signal?.aborted) left();
      signal?.addEventListener('abort', left, { once: true });
    });
    try {
      const first = await Promise.race([job.done, enough, aborted]);
      if (first.app) return answered(first);
      if (first.error) throw first.error;
      if (from.by !== 'person') job.waiters.add(who);
      if (first === 'left') throw problem('ended', `Nobody is waiting for ${job.name} any more. Installing it goes on.`);
      const question = os.records.all('questions').findLast((one) => one.app === source.text);
      if (question) throw problem('waiting', `The person has to say first whether ${job.name} may be installed. Ask for the same source again to go on waiting.`, { question });
      throw problem('timed_out', `${job.name} is still being installed: ${job.stage} Ask for the same source again to go on waiting.`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', left);
    }
  }

  const answered = ({ app, note }) => ({ app, ...(note && { note }) });

  function begin(source, entry, from, { kept, after } = {}) {
    const before = installed(source.key);
    const stop = new AbortController();
    /** @type {Job} */
    const job = {
      key: source.key, source: source.text, name: kept?.name ?? before?.name ?? entry?.name ?? source.name, kept, id: before?.id, icon: entry?.icon, state: 'working',
      stage: source.kind === 'own' ? 'Fetching its folder.' : source.kind === 'npm' ? 'Asking npm about it.' : source.kind === 'github' ? 'Asking GitHub about it.' : source.kind === 'web' ? 'Fetching the file.' : 'Looking at the files.',
      update: Boolean(before), by: from.by, waiters: new Set(),
      cancel: () => { job.quiet = true; stop.abort(problem('ended', `Installing ${job.name} was cancelled.`)); },
    };
    job.say = (stage) => { job.stage = stage; tell(); };
    job.done = carryOut({ job, source, entry, from, before, signal: stop.signal }).then(
      async (app) => {
        // What was kept of a program takes its place before anybody is told.
        await after?.(app);
        jobs.delete(job.key);
        for (const who of job.waiters) unheard.set(who, { at: Date.now(), app, note: job.note });
        tell();
        return { app, note: job.note };
      },
      (caught) => {
        const error = stop.signal.aborted ? stop.signal.reason : inWords(caught, source, job.name);
        for (const who of job.waiters) unheard.set(who, { at: Date.now(), error });
        // A no and a cancel are the person's own doing. There is nothing to tell them.
        if (['not_allowed', 'ended'].includes(error.code)) {
          job.quiet = true;
          jobs.delete(job.key);
        } else {
          job.state = 'failed';
          job.error = error;
          os.records.log({ type: 'install', text: `Couldn’t ${job.update ? 'update' : 'install'} ${job.name}: ${sentence(error)}`, from, ...(job.id ? { app: job.id } : {}) });
          // Keeping a program has its form to say it in. **Try again** in a line of the Store would lose what was kept.
          if (job.kept) jobs.delete(job.key);
        }
        tell();
        return { error };
      },
    );
    jobs.set(job.key, job);
    tell();
    return job;
  }

  /** @returns {Promise<string>} the app's id */
  async function carryOut({ job, source, entry, from, before, signal }) {
    const found = await lookUp(source, signal);
    if (found.pkg && !before && !entry && !job.kept) job.name = found.pkg.name;
    if (found.same && before && before.version === found.same) {
      if (before.source !== source.text) await noteSource(before, source.text);
      return before.id;
    }
    if (source.kind === 'own' && before && (await factsIn(os, before.id))?.made === found.print) return before.id;
    // Where it doesn't say how it is started, the person can choose before anything is installed. The action takes the
    // one that looks right. An update keeps what was chosen.
    if (before) job.script = (await factsIn(os, before.id))?.script;
    if (!job.script && !entry && !job.kept && found.choose && from.by === 'person') job.script = await choose(job, found.choose, signal);
    // Harbour OS has tried those on its list, and an app that is here already was allowed.
    const tried = Boolean(entry);
    const agreed = before && source.kind !== 'own' && !entryFor(readSource(before.source));
    if (source.kind !== 'file' && !tried && !agreed) {
      job.say('Waiting for you to allow it.');
      const sites = found.sites.length ? ` Its maker says that it uses ${new Intl.ListFormat('en').format(hostsOf(found.sites))}.` : '';
      const large = found.size ? ` It is about ${bytes(found.size)}.` : '';
      const { allow } = await os.permissions.ask({
        app: source.text,
        text: `Install ${found.pkg?.name ?? source.name} from ${{ npm: 'npm', github: 'GitHub' }[source.kind] ?? new URL(source.text).host}? It will be able to read everything in this workspace and use the internet. It can’t touch your real computer.${sites}${large}`,
      }, { signal });
      if (!allow) throw problem('not_allowed', `The person said “Not now”, so ${source.name} isn’t installed.`);
    }
    job.say('Waiting for another app to be ready.');
    return queue(async () => {
      signal.throwIfAborted();
      return build({ job, source, entry, from, found, signal });
    });
  }

  /** Waits for the person to pick a script. */
  function choose(job, { scripts, suggested }, signal) {
    return new Promise((done, fail) => {
      const left = () => { job.choice = undefined; fail(signal.reason); };
      signal.addEventListener('abort', left, { once: true });
      job.choice = {
        scripts, suggested, picked: suggested,
        take: () => {
          const { picked } = job.choice;
          signal.removeEventListener('abort', left);
          job.choice = undefined;
          job.say('Going on.');
          done(picked);
        },
      };
      job.say(looksRight(suggested));
    });
  }

  /** What there is to choose from, or null if a `package.json` says how it starts. */
  function choiceOf(pkg, kind) {
    const suggested = pkg && scriptInstead(pkg, kind);
    return suggested ? { suggested, scripts: Object.keys(pkg.scripts) } : null;
  }

  /** What can be known before anything is downloaded, and every reason not to. */
  async function lookUp(source, signal) {
    if (source.kind === 'own') {
      if (!installed(source.key) && await isTheirs(os, source.name)) {
        throw problem('failed', `There is another folder called ${source.name} in ${APPS}. Rename it first.`);
      }
      try {
        return { sites: [], ...(await doomFiles()) };
      } catch (error) {
        throw problem('failed', `It couldn’t be fetched from the server of this page: ${error.message}. Try again in a moment.`);
      }
    }
    if (source.kind === 'npm') {
      const record = await packageRecord(source.name, source.version, signal);
      const native = nativeOnly(record);
      if (native) throw problem('failed', `${source.name} ${native}${insteadOf(source.name)}`);
      if (!canStart(record, 'npm')) throw library(source.name, 'npm');
      return { same: record.version, sites: readSites(record.harbour?.sites), bin: record.bin, choose: choiceOf(record, 'npm') };
    }
    if (source.kind === 'github') {
      const token = (await os.permissions.secrets.get('github')) || null;
      const seen = await lookAt(source, token, signal);
      const native = seen.pkg && nativeOnly(seen.pkg);
      if (native) throw problem('failed', `${source.name} ${native}${insteadOf(seen.pkg.name)}`);
      return {
        same: seen.commit && versionOf(seen.pkg, seen.commit), sites: readSites(seen.pkg?.harbour?.sites), token: seen.private === false ? null : token, ref: source.ref,
        size: seen.size, choose: choiceOf(seen.pkg, 'github'),
      };
    }
    if (source.kind === 'web') return packed(await fetchPackage(source, signal), source);
    if (!(await inHome(os, source.path))) throw problem('not_found', `There is no file or folder called ${source.path}.`);
    if (source.path === APPS || source.path.startsWith(`${APPS}/.installing-`)) throw problem('bad_input', `${source.path} isn’t an app.`);
    // A package file that is here already is installed like one at an address.
    if (isPackage(source)) return packed(await readPackage(await os.runtime.files.read(source.path), source.path), source);
    return { sites: [], choose: choiceOf(await readJson(os, `${source.path}/package.json`), 'file') };
  }

  /** What a package file says before anything of it is installed. */
  function packed({ bytes, print, pkg }, source) {
    const native = nativeOnly(pkg);
    if (native) throw problem('failed', `${pkg.name} ${native}${insteadOf(pkg.name)}`);
    if (!canStart(pkg, 'npm')) throw library(pkg.name, 'web', source.text);
    return { same: versionOf(pkg, print), sites: readSites(pkg.harbour?.sites), bytes, print, pkg, choose: choiceOf(pkg, 'npm') };
  }

  async function noteSource(app, text) {
    const file = `${folderOf(app.id)}/.harbour-app/app.json`;
    const facts = await readJson(os, file);
    if (facts) await os.runtime.files.write(file, encode(factsText({ ...facts, source: text })));
    os.records.change('apps', app.id, { source: text });
  }

  /** The heavy part: into a folder beside the others, and from there into place. */
  async function build({ job, source, entry, from, found, signal }) {
    const { runtime, records } = os;
    // What is kept of a program is a copy, also if it ran in a folder beside the apps.
    const own = !job.kept && source.kind === 'file' && new RegExp(`^${APPS}/[^/]+$`).test(source.path) ? source.path.slice(APPS.length + 1) : null;
    const before = installed(source.key);
    const id = before?.id ?? (source.kind === 'own' ? source.name : own ?? (await freeId(source, found.pkg?.name ?? job.kept?.name)));
    // Kept now, or when it was installed.
    let keeping = job.kept ?? (before && (await factsIn(os, id))?.kept);
    if (own && (records.get('apps', own) ?? before) !== before) throw problem('bad_input', `${source.path} belongs to the app ${records.get('apps', own).name}, which is installed already.`);
    const home = folderOf(id);
    const fresh = !(await inHome(os, home));
    const from_ = `${APPS}/.installing-${id}`;
    const do_ = (kind, more, options) => work(os, { kind, ...more }, options);
    const write = (rel, text) => runtime.files.write(`${from_}/${rel}`, encode(text));
    let stopped = [];
    let swapped = false;
    try {
      if ((await inFolder(os, APPS)).some((one) => one.name === `.installing-${id}`)) await do_('gone', { paths: [from_] });

      // 1. The files.
      let base = '';
      let commit;
      if (source.kind === 'npm') {
        job.say(`Downloading ${source.name} and the packages it needs.`);
        await write('package.json', `${JSON.stringify({ name: id, private: true, description: `Made by Harbour OS to hold ${source.name}` }, null, 2)}\n`);
        await do_('fetch', { to: from_, npm: [`${source.name}@${found.same}`, '--save-exact', '--omit=dev'] }, { signal });
        base = `node_modules/${source.name}`;
      } else if (source.kind === 'web' || isPackage(source)) {
        job.say(`Downloading the packages that ${found.pkg.name} needs.`);
        await write('package.json', `${JSON.stringify({ name: id, private: true, description: `Made by Harbour OS to hold ${source.text}` }, null, 2)}\n`);
        await runtime.files.write(`${from_}/package.tgz`, found.bytes);
        await do_('fetch', { to: from_, npm: ['./package.tgz', '--omit=dev'] }, { signal });
        base = `node_modules/${found.pkg.name}`;
      } else if (source.kind === 'github') {
        job.say(`Downloading ${source.name} from GitHub.`);
        ({ commit } = await do_('fetch', { to: from_, clone: { address: `https://github.com/${source.name}`, ref: source.ref } }, { signal, env: found.token ? { GITHUB_TOKEN: found.token } : {} }));
      } else if (source.kind === 'own') {
        for (const [path, data] of Object.entries(found.files)) await runtime.files.write(`${from_}/${path}`, data);
      } else if (keeping) await bringKept({ source, id, from_, do_, write, job, signal, kept: keeping });
      else await bring({ source, id, from_, do_, write, job, signal });

      let pkg = await readJson(os, `${from_}/${base ? `${base}/` : ''}package.json`);
      if (!base) {
        const names = (await inFolder(os, from_)).map((one) => one.name);
        if (!pkg && keeping && !names.includes('package.json')) {
          await write('package.json', `${JSON.stringify({ name: id, private: true, scripts: { start: moved(keeping, home) } }, null, 2)}\n`);
          pkg = await readJson(os, `${from_}/package.json`);
        }
        if (!pkg && names.includes('package.json')) throw problem('failed', `The package.json of ${source.name} can’t be read: it isn’t proper JSON.`);
        if (!pkg && names.includes('index.html')) {
          for (const [name, text] of Object.entries(forFolder(id))) await write(name, text);
          pkg = await readJson(os, `${from_}/package.json`);
        }
        if (!pkg) throw problem('failed', `${source.name} isn’t an app: it has no package.json, and no index.html to show.`);
        if (source.kind !== 'npm' && !(keeping && !(await inHome(os, `${from_}/package.json`)))) {
          job.say(source.kind === 'own' ? 'Downloading its package from npm.' : 'Downloading the packages it needs.');
          await do_('fetch', { to: from_, npm: [] }, { signal });
        }
      }
      // Where the runtime puts a package of its own in the place of a native one, that doesn’t say what its command is.
      if (pkg && found.bin) pkg.bin ??= found.bin;
      if (!pkg) throw problem('failed', `npm said that it was done, but ${source.name} isn’t there.`);
      signal.throwIfAborted();

      // 2. What it is, and how it starts.
      const make = async (command, args) => {
        job.say('Building it.');
        await do_('run', { command, args, folder: from_ }, { signal });
      };
      if (pkg.main === 'harbour-serve.mjs' && pkg.dependencies?.['esbuild-wasm']) await make('node', [pkg.main, '--build']);
      // A package file is what npm would have given.
      const kind = source.kind === 'web' || isPackage(source) ? 'npm' : source.kind === 'own' ? 'file' : source.kind;
      // The command that the person kept is the one that counts, whatever its package.json starts.
      const { script, ...start } = keeping
        ? startOf(moved(keeping, home), home)
        : await findStart({ files: runtime.files, root: from_, home, base, pkg, kind, called: source.name, script: job.script, build: () => make('npm', ['run', 'build']) });
      if (script) job.note = looksRight(script);
      if (entry?.folder) start.folder = entry.folder;
      // What its programs always get.
      if (entry?.given) start.env = { ...entry.given };
      const about = aboutApp(pkg, source.name, entry);
      if (keeping) {
        about.name = keeping.name;
        about.icon = keeping.icon;
        // What the command named in the old place is named in the new one from now on.
        keeping = { ...keeping, command: moved(keeping, home), was: home };
      }
      let icon = null;
      if (about.icon && (await inHome(os, `${from_}/${base ? `${base}/` : ''}${about.icon}`))) icon = `${home}/${base ? `${base}/` : ''}${about.icon}`;
      else if (entry) {
        await write('.harbour-app/icon.svg', entry.icon);
        icon = `${home}/.harbour-app/icon.svg`;
      }
      const facts = {
        form: 1, id, ...about, icon, start, source: source.kind === 'own' ? 'built-in' : source.text,
        // The commit whole, so that the very same can be fetched again.
        ...(commit && { commit }),
        ...(script && { script, base }),
        ...(keeping && { kept: keeping }),
        ...(source.kind === 'own' && { made: found.print }),
        version: source.kind === 'npm' || source.kind === 'own' ? pkg.version : found.print ? versionOf(pkg, found.print) : commit ? versionOf(pkg, commit) : pkg.version ?? (await printOf(source.path)),
      };
      await write('.harbour-app/app.json', factsText(facts));
      signal.throwIfAborted();

      // 3. Into place. From here on it is quick, and isn't cancelled any more.
      job.say(before ? 'Putting the new version in place.' : 'Putting it in place.');
      stopped = alivePrograms(os, id).map((program) => program.id);
      for (const program of stopped) await endOf(os, program);
      await do_('swap', { from: from_, to: home, old: `${APPS}/.old-${id}`, own: Boolean(own) });
      swapped = true;
      if (entry && !before) await prepare({ entry, home, start, do_, job });

      const kept = keptFor(os, id);
      const settings = { ...entry?.given, ...kept?.settings };
      for (const [name, value] of Object.entries(settings)) {
        if (value && typeof value === 'object' && !(await os.permissions.secrets.get(`app:${id}:${name}`))) delete settings[name];
      }
      const extraArgs = kept?.extraArgs ?? (entry?.words ?? []).map((word) => word.replaceAll(`${APPS}/${idFrom(source.name)}/`, `${home}/`));
      writeRecord(os, id, facts, { settings, extraArgs });
      if (kept) forget(os, id);
      if (source.kind === 'own') noteGone(os, id, false);
      const was = before?.version;
      const { name, version } = facts;
      records.log({ type: 'install', app: id, from, text: before ? `Updated ${name}${was !== version && version ? ` from ${was} to ${version}` : ''}` : `Installed ${name}${version ? ` ${version}` : ''}` });
      return id;
    } catch (error) {
      await do_('gone', { paths: [from_] }).catch(() => {});
      if (swapped && !before) await do_('remove', { folder: home, data: fresh, old: `${APPS}/.old-${id}` }).catch(() => {});
      throw error;
    } finally {
      if (source.path?.startsWith(`${DROPPED}/`)) await do_('gone', { paths: [source.path] }).catch(() => {});
      // Its record is the new one by now, or still the old one if that didn't work.
      for (const program of stopped) await Promise.resolve(os.programs.startAgain(program)).catch(() => {});
    }
  }

  /** A folder or a single file from this workspace. */
  async function bring({ source, id, from_, do_, write, job, signal }) {
    job.say('Copying the files.');
    const cut = source.path.lastIndexOf('/');
    const isFolder = (await inFolder(os, source.path.slice(0, cut))).find((one) => one.name === source.name).folder;
    if (isFolder) {
      await do_('fetch', { to: from_, copy: source.path }, { signal });
      return;
    }
    const bytes = await os.runtime.files.read(source.path);
    const { files } = forFile(source.name, new TextDecoder().decode(bytes), id, aboutApp({}, source.name.replace(/\.\w+$/, '')).name);
    await os.runtime.files.write(`${from_}/${source.name}`, bytes);
    for (const [name, text] of Object.entries(files)) await write(name, text);
  }

  /** The command of what was kept, with its new folder where it named the old one. */
  const moved = ({ command, was, single }, home) => {
    if (was === home) return command;
    // Of the home folder only single files have moved, so only the one that is started is named anew.
    if (single) return command.replaceAll(was, `${home}/${was.slice(HOME.length + 1)}`);
    return command.split(`${was}/`).join(`${home}/`);
  };

  /** The folder of a program that is kept, or of the home folder one file and what was ticked. */
  async function bringKept({ source, id, from_, do_, write, job, signal, kept }) {
    job.say('Copying the files.');
    const cut = source.path.lastIndexOf('/');
    const single = !(await inFolder(os, source.path.slice(0, cut))).find((one) => one.name === source.name)?.folder;
    if (!single) {
      await do_('fetch', { to: from_, copy: source.path, modules: !(await inHome(os, `${source.path}/package.json`)) }, { signal });
      return;
    }
    const rel = source.path.slice(HOME.length + 1);
    await do_('fetch', { to: from_, copy: HOME, only: [rel, ...kept.also] }, { signal });
    if (await inHome(os, `${from_}/package.json`)) return;
    const needs = needsOf(new TextDecoder().decode(await os.runtime.files.read(source.path)));
    await write('package.json', `${JSON.stringify({ name: id, private: true, scripts: { start: moved(kept, folderOf(id)) }, ...(Object.keys(needs).length && { dependencies: needs }) }, null, 2)}\n`);
  }

  /** The examples and the one command that some on our list need. What they make is the person's from then on. */
  async function prepare({ entry, home, start, do_, job }) {
    for (const [path, text] of Object.entries(entry.homeFiles ?? {})) {
      if (!(await inHome(os, path))) await os.runtime.files.write(path, encode(text));
    }
    if (!entry.files && !entry.once) return;
    const { makes } = await do_('data', { folder: home, examples: entry.files, makes: entry.once?.makes });
    if (!entry.once || makes) return;
    job.say('Preparing its folder.');
    await do_('run', { command: start.command, args: [...start.args, ...entry.once.args], folder: home });
  }

  /** A name for its folder that nobody uses, unless it was this app's before. */
  async function freeId(source, called) {
    const name = called ?? (source.kind === 'file' ? source.name.replace(/\.(html?|[jt]sx?|[cm][jt]s)$/i, '') : source.name);
    const taken = new Set((await inFolder(os, APPS)).map((one) => one.name));
    for (let n = 1; ; n += 1) {
      const id = n === 1 ? idFrom(name) : `${idFrom(name)}-${n}`;
      if (BUILT_IN.includes(id) || os.records.get('apps', id)) continue;
      const kept = keptFor(os, id);
      if (kept ? kept.key === source.key : !taken.has(id)) return id;
      if (kept && !taken.has(id)) {
        // Its folder has gone meanwhile, so what was kept beside it is of no use.
        await dropSecrets(os, { id, settings: kept.settings });
        forget(os, id);
        return id;
      }
    }
  }

  async function printOf(path) {
    const text = await readText(os, path);
    if (!text) return undefined;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encode(text)));
    return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, SHORT);
  }

  /** Whether there is something newer, without installing it. */
  async function newest(app, signal) {
    const { source } = wanted(app.source);
    if (source.kind === 'npm') return (await packageRecord(source.name, source.version, signal)).version;
    if (source.kind === 'github') {
      const { commit, pkg } = await lookAt(source, (await os.permissions.secrets.get('github')) || null, signal);
      return commit && versionOf(pkg, commit);
    }
    if (source.kind === 'web') {
      const { pkg, print } = await fetchPackage(source, signal);
      return versionOf(pkg, print);
    }
    return null;
  }

  /** What was found out lately, by app: `{ version, at }`. The menu of an app asks each time it opens. */
  const known = new Map();
  /** The newer version of an app, or null if it has the newest, stays at its own, or nobody can tell. */
  async function newer(app) {
    const source = app.source && app.source !== 'built-in' ? readSource(app.source) : null;
    if (!source || source.kind === 'file' || (source.version && /^\d/.test(source.version))) return null;
    let last = known.get(app.id);
    if (!last || Date.now() - last.at > 600_000) {
      last = { version: await newest(app), at: Date.now() };
      known.set(app.id, last);
    }
    return last.version && last.version !== app.version ? last.version : null;
  }

  /** The scripts of an app that doesn't say how it is started, and the one that starts it, or null. */
  async function scriptsOf(id) {
    const facts = await factsIn(os, id);
    if (!facts?.script) return null;
    const pkg = await readJson(os, `${folderOf(id)}/${facts.base ? `${facts.base}/` : ''}package.json`);
    return pkg?.scripts ? { now: facts.script, all: Object.keys(pkg.scripts) } : null;
  }

  /** Starts an app with another of its scripts from now on. */
  async function useScript(id, script) {
    await queue(async () => {
      const facts = await factsIn(os, id);
      const home = folderOf(id);
      const { base = '' } = facts;
      const pkg = await readJson(os, `${home}/${base ? `${base}/` : ''}package.json`);
      const kind = base ? 'npm' : readSource(facts.source).kind === 'github' ? 'github' : 'file';
      const build = () => work(os, { kind: 'run', command: 'npm', args: ['run', 'build'], folder: home });
      const { script: taken, ...start } = await findStart({ files: os.runtime.files, root: home, home, base, pkg, kind, called: facts.name, script, build: base ? undefined : build });
      const next = { ...facts, script: taken, start: { ...start, ...(facts.start.env && { env: facts.start.env }) } };
      await os.runtime.files.write(`${home}/.harbour-app/app.json`, encode(factsText(next)));
      os.records.change('apps', id, { start: next.start });
    });
  }

  return {
    install,
    scriptsOf,
    useScript,
    newest,
    newer,
    /** Puts the Doom that this Harbour OS carries in the place of the one that is installed. Nobody waits for it. */
    renewDoom: () => {
      if (jobs.get(doom.source)?.state === 'working') return;
      const { source, entry } = wanted(doom.source);
      begin(source, entry, { by: 'script', name: 'Harbour OS' });
    },
    all: () => [...jobs.values()],
    get: (key) => jobs.get(key),
    /** Takes away a failure that the person has seen. */
    dismiss: (key) => { if (jobs.get(key)?.state === 'failed') { jobs.delete(key); tell(); } },
    stopAll: () => { for (const job of jobs.values()) if (job.state === 'working') job.cancel(); },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** A `.tgz` in this workspace. A folder can't end like that and be one, so the name is enough. */
const isPackage = (source) => source.kind === 'file' && /\.tgz$/i.test(source.path);

const encoder = new TextEncoder();
const encode = (text) => encoder.encode(text);

const versionOf = (pkg, commit) => `${pkg?.version ? `${pkg.version}+` : ''}${commit.slice(0, SHORT)}`;

/** What a program printed, as a reason that a person can use. */
export function inWords(error, source, name) {
  if (typeof error.code === 'string' && /^[a-z_]+$/.test(error.code) && !error.step) return error;
  const said = String(error.said ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  const lines = said.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const fail = (message) => problem('failed', message, { cause: error });
  if (error.step === 'npm') {
    const missing = /'([^']+)' (?:is not in this registry|could not be found)/.exec(said)?.[1].replace(/(.)@[^@/]*$/, '$1');
    if (/\bE404\b/.test(said)) return fail(`It needs a package that npm doesn’t have${missing ? `: ${missing}` : ''}.`);
    if (/\bETARGET\b/.test(said)) return fail(`It needs a version of a package that npm doesn’t have: ${/No matching version found for (\S+?)\.?(\s|$)/.exec(said)?.[1] ?? 'npm doesn’t say which'}.`);
    if (/EBADPLATFORM|not found in cache|ENOEXEC|Exec format error/.test(said)) return fail('It needs a package that is a native program. Only JavaScript and WebAssembly run in a browser, so it can’t run here.');
    if (/ENOTFOUND|ETIMEDOUT|ECONNRE|EAI_AGAIN|network/i.test(said)) return fail('npm couldn’t be reached while downloading. Check the internet connection and try again.');
  }
  if (error.step === 'git') {
    // Before "not found" below, which git says of a branch too.
    if (source.ref && /Remote branch|HEAD|pathspec|invalid reference|did not match|unable to read tree/i.test(said)) return fail(`The project ${source.name} has no branch, tag or commit called ${source.ref}.`);
    if (/Authentication failed|not found|404|403|401/i.test(said)) return fail(`GitHub didn’t give out the project ${source.name}. Either it doesn’t exist, or it is private and your GitHub account can’t see it here.`);
  }
  const useful = lines.filter((line) => !/A complete log of this run|^npm (error|ERR!) (code|errno|syscall|path|command|A complete)|^at |^npm error$|^npm notice|^\S*Node\.js v/.test(line)).map((line) => line.replace(/^npm (error|ERR!)\s*/, '')).filter(Boolean);
  const reason = useful.slice(-3).join(' ').slice(-400) || sentence(error);
  const what = { npm: 'npm couldn’t get its packages', git: 'git couldn’t get its files', run: 'A command that prepares it failed' }[error.step];
  return fail(what ? `${what}: ${reason}` : `${name} couldn’t be installed: ${reason}`);
}
