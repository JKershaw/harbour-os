// Built from canon/harbour-os/permissions.md and canon/parts.md: the few things Harbour OS asks the person first,
// the secrets it keeps, the GitHub account, the sites that go through our server, and what `git` is told. It draws nothing: Desktop shows the questions, from the records.
//
// In the browser it keeps `localStorage["harbour-os-3-permissions"]`, in the form written at the top of secrets.js,
// and for a moment two names in `sessionStorage`, which are written at the top of account.js. What is kept about the
// sites is in `harbour-os-3-sites`, which is described in sites.js.
import { createStore } from './secrets.js';
import { createQuestions, hasEnded } from './questions.js';
import { createAccount } from './account.js';
import { createGithubQuestion, createShared } from './github.js';
import { createGrants, projectOf, sameProject } from './grants.js';
import { createGitDesk } from './git.js';
import { createSites } from './sites.js';
import { failure } from './errors.js';

/** What the Store shows for each thing in an app's `allowed`. */
const WORDS = { github: 'Use your GitHub account' };

const idOf = (thing) => (typeof thing === 'object' && thing ? thing.id : thing);

export function create(os, options = {}) {
  const store = createStore(() => os.files?.workspace?.id ?? 'default', options.storage);
  const questions = createQuestions(os, store.hide);
  const account = createAccount(os, store, { withdraw }, options.page);
  account.comeBack();
  const askForGithub = createGithubQuestion(os, questions, allow, account);
  const grants = createGrants(os, store);
  const waitForGit = createShared();
  const git = createGitDesk(os, tokenForGit, options);
  const sites = createSites(os, { questions, account, storage: options.storage, page: options.page });
  let listening = false;

  const allowed = (app, name) => !!os.records.get('apps', app)?.allowed?.some((one) => one.id === name);

  function setAllowed(app, name, yes) {
    const record = os.records.get('apps', app);
    if (!record) throw failure('not_found', `There is no app called \`${app}\`.`);
    const others = (record.allowed ?? []).filter((one) => one.id !== name);
    if (!yes && others.length === (record.allowed ?? []).length) return;
    os.records.change('apps', app, { allowed: yes ? [...others, { id: name, text: WORDS[name] ?? name }] : others });
  }

  /** Takes back what was removed while this workspace was closed. */
  function catchUp() {
    sites.prune(); // a site may have gone from the list while this workspace was closed
    const names = store.revoked();
    const apps = names.length ? os.records.all('apps') : [];
    if (!apps.length) return; // nothing to do, or the records aren't loaded yet
    store.forgetRevoked();
    if (names.includes('github')) grants.clear();
    for (const app of apps) for (const name of names) setAllowed(app.id, name, false);
  }

  function allow(app, name, yes) {
    catchUp();
    // A site is allowed by being on the list, which all apps share.
    if (name.startsWith('site:')) {
      const record = os.records.get('apps', idOf(app));
      if (!record) throw failure('not_found', `There is no app called \`${idOf(app)}\`.`);
      return yes ? sites.add(name.slice(5), record) : sites.remove(name.slice(5));
    }
    // What `git` may do is the same for every app. The Store's **Get** is a yes to reading one project.
    if (name.startsWith('git:')) {
      const project = projectOf(name.slice(4));
      if (!project) throw failure('bad_input', 'A project is written as `OWNER/NAME`.');
      return yes ? allowGit(project, false) : grants.remove(project);
    }
    setAllowed(idOf(app), name, yes);
  }

  function listen() {
    if (listening) return;
    listening = true;
    // Called in the middle of somebody else's change, so what follows from it waits until that is done.
    os.records.on(({ kind, id, record }) => {
      if (kind === 'programs' && hasEnded(record)) {
        queueMicrotask(() => {
          // One that is only stopping may yet fail to stop, and then its `git` must still be heard.
          if (record?.state !== 'stopping') git.forget(id);
          for (const question of questions.which((entry) => entry.program === id)) {
            questions.settle(question, false, 'Not answered, because the program ended');
          }
        });
      }
      if (kind === 'apps') {
        queueMicrotask(() => {
          catchUp();
          // The switch in Settings can answer a question, and uninstalling makes it pointless.
          const yes = allowed(id, 'github');
          if (yes || !os.records.get('apps', id)) {
            for (const question of questions.which((entry) => entry.github === id)) questions.settle(question, yes);
          }
        });
      }
    });
  }

  /** Keeps a yes, and answers every waiting question that it covers. */
  function allowGit(project, send) {
    grants.add(project, send);
    const covered = (entry) => entry.git && sameProject(entry.git.project, project) && (send || !entry.git.send);
    for (const question of questions.which(covered)) questions.settle(question, true);
  }

  /** Waits until there is an account, as long as it takes. No is said by the person at GitHub, or by ending the program. */
  function connecting(signal) {
    let end;
    return new Promise((resolve) => {
      // Somebody may close GitHub's window without an answer, and nothing says so. So the button stays.
      const close = account.notice(`git is waiting for a GitHub account. ${account.WHERE}`, undefined, false);
      const off = account.on(({ account: name }) => { if (name !== null) resolve(true); });
      const stop = () => resolve(false);
      signal?.addEventListener('abort', stop, { once: true });
      end = () => { off(); close(); signal?.removeEventListener('abort', stop); };
      if (account.connected()) resolve(true);
    }).finally(() => end?.());
  }

  /** What the question says depends on this. When it changes, the question is asked afresh. */
  const standing = () => JSON.stringify([account.connected() && account.state().account, account.narrowable()]);

  /**
   * Puts up the question about one project.
   * @returns {Promise<{ allow: boolean, ticked: boolean } | null>} nothing if the account changed
   *   while it waited, so that it has to be asked in other words
   */
  async function askForGit(program, project, send, signal) {
    const connect = !account.connected();
    const changed = new AbortController();
    const before = standing();
    const off = account.on(() => { if (standing() !== before) changed.abort(); });
    const first = connect ? ` None is connected yet, so “Connect GitHub” opens GitHub’s page. ${account.WHERE.replaceAll('`', '')}` : '';
    const wide = !connect && !account.narrowable() ? ' The token that was pasted in can’t be made narrower, so git gets all that it can do.' : '';
    try {
      return await waitForGit(JSON.stringify([program, project.toLowerCase(), send, before]), AbortSignal.any([signal, changed.signal]), async (gone) => {
        let pressed = false;
        const answer = await questions.ask({
          app: os.records.get('programs', program)?.app ?? 'terminal',
          for: program,
          text: `Let git ${send ? 'send to' : 'read'} ${project} with your GitHub account?${first}${wide}`,
          ...(!send && { box: 'It may also send to it' }),
          connect,
        }, {
          signal: gone,
          git: { project, send },
          personOnly: () => !account.connected(),
          onAnswer(yes, ticked) {
            pressed = true;
            if (!yes) return;
            if (account.connected()) allowGit(project, send || ticked);
            // Straight from the click, because it opens a window.
            else account.connect().catch((error) => { if (error.code !== 'ended') os.desktop.notice({ text: error.message, bad: true }); });
          },
        });
        // A box counts only if somebody answered this question, and not the one that settled it.
        return { ...answer, ticked: pressed && answer.ticked };
      });
    } catch (error) {
      if (changed.signal.aborted && !signal.aborted) return null;
      throw error;
    } finally {
      off();
    }
  }

  /** The key for one project, or nothing. */
  async function keyFor(project, send) {
    try {
      const key = await account.keyFor(project, send);
      // It ends by itself, and until then a program may print it.
      if (key?.narrow) store.hideForNow(key.token, Math.max(15 * 60_000, key.ends - Date.now() || 0));
      return key?.token ?? null;
    } catch (error) {
      os.desktop.notice({ text: error.message, bad: true });
      return null;
    }
  }

  /** @param {{ project: string, send: boolean }} wanted what a `git` of this program asks for */
  async function tokenForGit(program, wanted, signal = new AbortController().signal) {
    listen();
    catchUp();
    const project = projectOf(wanted.project);
    const send = wanted.send === true || wanted.send === 'send';
    if (!project) return null;
    for (;;) {
      signal.throwIfAborted();
      const before = account.connected() && grants.covering(project, send);
      if (before) return keyFor(project, before.send);
      if (!account.connected() && !account.state().app) {
        account.notice('git asked for a GitHub account, and none is connected. A token can be pasted in Settings.', undefined, false);
        return null;
      }
      const answer = await askForGit(program, project, send, signal);
      if (!answer) continue;
      if (!answer.allow) return null;
      // Connecting from this question is the yes for what was asked. It is kept once there is somebody to keep it for.
      if (!account.connected() && !(await waitForGit('connect', signal, connecting))) return null;
      signal.throwIfAborted();
      // Unless it is kept already, by the press itself or by the yes to another question.
      if (answer.ticked || !grants.covering(project, send)) allowGit(project, send || answer.ticked);
    }
  }

  /** The environment that a program of this app gets from its settings and the person's secrets. */
  async function env(app, program) {
    listen();
    catchUp();
    const id = idOf(app);
    const record = os.records.get('apps', id);
    if (!record) return {};
    const running = os.records.get('programs', idOf(program));
    const result = {};
    for (const [name, value] of Object.entries(record.settings ?? {})) {
      const text = value?.secret ? store.get(`app:${id}:${name}`) : value;
      if (['string', 'number', 'boolean'].includes(typeof text) && text !== '') result[name] = String(text);
    }

    // Only an app that has a setting for it gets the account's own key. `git` asks for one of its own.
    const wants = record.wants?.some((setting) => setting.name === 'GITHUB_TOKEN');
    if (wants && !result.GITHUB_TOKEN && account.connected()) {
      if (!allowed(id, 'github')) await askForGithub(id, idOf(program));
      const token = allowed(id, 'github') && (await account.fresh());
      if (token && allowed(id, 'github')) result.GITHUB_TOKEN = token;
    }
    // Every program gets a word, with which the `git` in it, or in what it starts, can ask.
    // One that ended while its question waited gets none: nothing would ever take it back.
    if (!running || !hasEnded(os.records.get('programs', idOf(program)))) result.HARBOUR_ASK = await git.word(idOf(program));
    return result;
  }

  const secrets = {
    // The one that is good now, which may have to be fetched first.
    get: async (name) => (name === 'github' ? account.fresh() : store.get(name)),
    async set(name, text) {
      store.set(name, text);
      if (name === 'github') account.changed();
    },
    names: async () => store.names(),
    drop: async (workspace) => store.drop(workspace),
    clear: async () => {
      store.clear();
      sites.clear();
    },
    async remove(name) {
      if (name === 'github') await account.disconnect();
      else store.remove(name);
    },
  };

  /** Takes the account away from the apps that had it, in every workspace. */
  async function withdraw() {
    catchUp();
    grants.clear();
    for (const app of os.records.all('apps')) setAllowed(app.id, 'github', false);
    for (const question of questions.which((entry) => entry.github)) questions.settle(question, false);
    const others = ((await os.files?.workspaces?.list()) ?? []).filter((one) => one.id !== os.files.workspace.id);
    if (others.length) store.revoke('github', others.map((one) => one.id));
  }

  return {
    begin() {
      listen();
      account.begin();
      sites.begin();
      os.controls.handle('answer', (input, from) => questions.answer(input, from));
    },
    async ask(question, { signal } = {}) {
      listen();
      return questions.ask(question, { signal });
    },
    allow: async (app, name, yes) => allow(app, name, yes),
    env,
    secrets,
    sites: { state: sites.state, set: sites.set, on: sites.on, hosts: sites.hosts, may: sites.may, word: sites.word },
    github: {
      state: account.state, connect: account.connect, useToken: account.useToken, disconnect: account.disconnect, projects: account.projects, on: account.on,
      git: async () => { catchUp(); return grants.list(); },
      takeBack: async (project) => { catchUp(); grants.remove(String(project)); },
    },
    hide: store.hide,
    /** Covers up in every answer, for a quarter of an hour, what isn't kept, such as the code of a sign-in. */
    hideForNow: store.hideForNow,
  };
}
