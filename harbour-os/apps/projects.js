// Built from canon/harbour-os/apps.md, "Your projects": the projects that were chosen on GitHub, and getting one with
// `git clone`. What it knows is kept as long as the desktop is open, so that closing the Store stops nothing.

import { problem, sentence } from './errors.js';
import { alivePrograms, inFolder, inHome, readJson, readText } from './folder.js';
import { canBeApp, sizeOnGitHub } from './github.js';
import { CANON } from './list.js';
import { APPS, HOME, readSource } from './source.js';

const PERSON = { by: 'person' };
const FRESH = 20_000;
export const placeOf = (name) => `${HOME}/${name.split('/')[1]}`;

/** @param {(fn: Function, onWait?: Function) => Promise} queue one heavy thing at a time */
export function createProjects(os, queue, installer) {
  const listeners = new Set();
  const tell = () => { for (const fn of [...listeners]) fn(); };
  /** `list` is null until GitHub has answered. */
  const state = { list: null, asking: false, failed: null };
  let askedAt = 0;
  /** What is being done with a project, by its name: `{ stage, cancel }` or `{ error }`. */
  const jobs = new Map();
  /** What lies in the home folder under a project's name: `{ ours, canon }`. */
  let there = new Map();
  /** Whether it can be started as an app, by its name and its last change. */
  const starts = new Map();
  /** How large GitHub says that it is, in bytes, for those that can be installed. */
  const sizes = new Map();

  const account = () => os.permissions.github.state().account;
  const act = (name, input) => os.controls.do(name, input, PERSON);

  /** Asks GitHub, unless it has just answered. */
  async function load(again) {
    if (account() === null || state.asking || (!again && state.list && Date.now() - askedAt < FRESH)) return;
    state.asking = true;
    state.failed = null;
    askedAt = Date.now();
    tell();
    const whose = account();
    try {
      const list = await os.permissions.github.projects();
      if (whose === account()) state.list = list;
    } catch (error) { state.failed = sentence(error); }
    state.asking = false;
    if (whose !== account()) return void load(true);
    await look();
    tell();
  }

  /** Looks into the home folder. */
  async function look() {
    if (!state.list) return;
    const names = new Set((await inFolder(os, HOME).catch(() => [])).map((one) => one.name));
    const found = await Promise.all(state.list.map(({ name }) => name).filter((name) => names.has(name.split('/')[1])).map(async (name) => {
      const path = placeOf(name);
      const from = /^\s*url\s*=\s*(\S+)/m.exec((await readText(os, `${path}/.git/config`)) ?? '')?.[1] ?? '';
      const ours = from.toLowerCase().replace(/\.git$/, '').endsWith(`github.com/${name.toLowerCase()}`);
      return [name, { ours, canon: ours && (await inFolder(os, path)).some((one) => one.folder && one.name === 'canon') }];
    }));
    const now = new Map(found);
    if (JSON.stringify([...now]) === JSON.stringify([...there])) return;
    there = now;
    tell();
  }

  const keyOf = ({ name, changed }) => `${name} ${changed}`;
  async function askWhetherItStarts(project) {
    const key = keyOf(project);
    if (starts.has(key)) return;
    starts.set(key, null);
    const token = await os.permissions.secrets.get('github');
    const answer = await canBeApp(project.name, token).catch(() => null);
    if (answer === null) starts.delete(key);
    else {
      starts.set(key, answer);
      if (!answer) return;
      const size = await sizeOnGitHub(project.name, token);
      if (size) sizes.set(key, size);
      tell();
    }
  }

  async function get({ name }) {
    if (jobs.get(name)?.stage) return;
    const stop = new AbortController();
    const { signal } = stop;
    const path = placeOf(name);
    const job = { stage: 'Asking GitHub for it.', cancel: () => stop.abort() };
    const say = (stage) => { if (job.stage !== stage) { job.stage = stage; tell(); } };
    jobs.set(name, job);
    tell();
    // Pressing Get is the yes for reading this one project, so that `git` doesn't ask again later. It is kept for the
    // whole workspace, whichever app is named.
    await Promise.resolve(os.permissions.allow('terminal', `git:${name}`, true)).catch(() => {});
    // It gets its own name when all of it is there. What is left of one that was interrupted goes at the next start.
    const half = `${APPS}/.installing-get-${name.split('/')[1]}`;
    const isThere = async () => { if (await inHome(os, path)) throw problem('failed', `There is something called ${path} already, so nothing was changed.`); };
    try {
      await isThere();
      await queue(async () => {
        signal.throwIfAborted();
        await os.runtime.files.remove(half).catch(() => {});
        try {
          await clone(name, half, { say, signal });
          await isThere();
          await os.runtime.files.rename(half, path);
        } catch (error) {
          await os.runtime.files.remove(half).catch(() => {});
          throw error;
        }
      }, () => say('Waiting for something else to be ready.'));
      jobs.delete(name);
      os.records.log({ type: 'install', text: `Fetched ${name} from GitHub into ${path}`, from: PERSON });
      await look();
      tell();
      if (there.get(name)?.canon) await showStore();
      else await act('open', { screen: 'files', about: path });
    } catch (error) {
      if (signal.aborted) jobs.delete(name);
      else jobs.set(name, { error: sentence(error) });
      await look().catch(() => {});
      tell();
    }
  }

  /** Where Open in Canon is. The window is left as it is, or it would lose the place it was scrolled to. */
  function showStore() {
    const window = os.records.all('windows').find((one) => one.shows.screen === 'store');
    return window ? act('arrange', { window: window.id, front: true }) : act('open', { screen: 'store', about: 'your-projects' });
  }

  async function clone(name, to, { say, signal }) {
    const token = await os.permissions.secrets.get('github');
    const running = await os.programs.guard(os.runtime.run({
      command: 'git', args: ['clone', '--progress', `https://github.com/${name}`, to], folder: HOME, env: token ? { GITHUB_TOKEN: token } : {}, size: { cols: 200, rows: 30 },
    }));
    let said = '';
    running.onOutput((text) => {
      said = (said + text).slice(-4000);
      const size = said.match(/Receiving objects: +([\d.]+ MiB)/g)?.at(-1).split(': ')[1];
      if (/Updating files/.test(said)) say('Putting the files in place.');
      else if (parseFloat(size) > 0) say(`Fetching it: ${size.trim().replace('MiB', 'MB')} so far.`);
      else say('Fetching it.');
    });
    const end = () => Promise.resolve(running.force()).catch(() => {});
    signal.addEventListener('abort', end, { once: true });
    if (signal.aborted) end();
    const { code } = await os.programs.guard(running.ended);
    signal.removeEventListener('abort', end);
    signal.throwIfAborted();
    if (code === 0) return;
    if (/Authentication failed|not found|40[134]/i.test(said)) throw problem('failed', `GitHub didn’t give out ${name}. It may not be among the projects you chose any more.`);
    const lines = said.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split(/[\r\n]+/).map((line) => line.trim()).filter((line) => line && !/^(Cloning into|Receiving objects)/.test(line));
    throw problem('failed', `git couldn’t get it: ${lines.slice(-2).join(' ') || `it ended with ${code}`}`);
  }

  /** Opens Canon with a project, and gets Canon first if it isn't there. */
  async function openInCanon({ name }) {
    if (jobs.get(name)?.stage) return;
    const { key } = readSource(CANON);
    const find = () => os.records.all('apps').find((app) => app.source !== 'built-in' && readSource(app.source).key === key);
    const path = placeOf(name);
    let app = find();
    let end;
    try {
      if (!app) {
        const show = () => { jobs.set(name, { stage: `Installing Canon first. ${installer.get(key)?.stage ?? ''}`.trim(), cancel: () => installer.get(key)?.cancel() }); tell(); };
        show();
        end = installer.on(() => { if (installer.get(key)?.state === 'working' && !jobs.get(name)?.stage?.endsWith(installer.get(key).stage)) show(); });
        const answer = await act('install', { source: CANON, seconds: 900 });
        if (!answer.ok && answer.code !== 'ended') throw answer;
        app = find();
        if (!app) return;
      }
      // Canon writes down where it is at work on a project. A second one there would only say so and end.
      const address = (await readJson(os, `${path}/.canon/running.json`))?.address;
      const port = address && Number(new URL(address).port);
      const open = port && alivePrograms(os, app.id).some((program) => program.pages?.some((page) => page.port === port));
      const answer = await act('open', open ? { port } : { app: app.id, args: ['--in', path], new: true });
      if (!answer.ok) throw answer;
      jobs.delete(name);
    } catch (error) {
      jobs.set(name, { error: `Canon couldn’t be opened. ${sentence(error)}` });
    } finally {
      end?.();
      if (jobs.get(name)?.stage) jobs.delete(name);
      tell();
    }
  }

  return {
    state,
    load,
    look,
    get,
    openInCanon,
    askWhetherItStarts,
    starts: (project) => starts.get(keyOf(project)) === true,
    size: (project) => sizes.get(keyOf(project)),
    there: (name) => there.get(name),
    job: (name) => jobs.get(name),
    dismiss(name) { jobs.delete(name); tell(); },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    begin() {
      let was = JSON.stringify(account());
      os.permissions.github.on(() => {
        // Also when it is the same account again, because other projects may have been chosen.
        const now = JSON.stringify(account());
        if (now !== was) state.list = null;
        was = now;
        askedAt = 0;
        tell();
      });
      // Whoever goes to another window may choose other projects there. Going into a program's page isn't leaving.
      globalThis.addEventListener?.('blur', () => setTimeout(() => { if (!document.hasFocus()) askedAt = 0; }));
    },
  };
}
