// Built from canon/harbour-os/settings.md ("GitHub"), canon/packs/github-sign-in.md and canon/parts.md (`github`): the one
// account there is. It is connected on GitHub's own page or with a token that somebody pasted in, and is kept fresh.
//
// What is known about it is kept in secrets.js. In `sessionStorage`, `harbour-os-3-github` holds what the server's page
// handed over when the page went to GitHub itself, and until then a note that it went. `harbour-os-3-permissions` holds
// the address it left. The server's page speaks to open tabs over the `BroadcastChannel` of the same name.
//
// Only the newest press counts: Connect GitHub, a token, or Disconnect, in any tab. Each is noted in secrets.js, and
// whatever answers an older one, however late, changes nothing.
import { failure } from './errors.js';

const API = 'https://api.github.com';
const SERVER = '/auth/github/';
const NAME = 'harbour-os-3-github';
const LEFT = 'harbour-os-3-permissions';
const LOCK = 'harbour-os-3-permissions-renew';
const MINUTE = 60_000;
/** A token is renewed this long before its end. */
const EARLY = 10 * MINUTE;
/** The word that brings the answer back is good for as long. */
const PATIENCE = 10 * MINUTE;

/** Where it goes, said wherever somebody can connect it. */
export const WHERE = '`git` reaches GitHub through the server of this Harbour OS, encrypted from this tab to GitHub, so the server can’t read it.';

const SAID = {
  access_denied: 'GitHub wasn’t connected, because the answer there was no.',
  bad_state: 'GitHub wasn’t connected: its answer came too late, or belongs to another try. Try it again.',
  no_code: 'GitHub wasn’t connected. If an owner of the organisation has to agree first, connect it again after that.',
  not_ready: 'This server can’t connect GitHub now. In Settings, a token can be pasted in instead.',
  unreachable: 'GitHub didn’t answer our server. Try it again in a little while.',
};
// What GitHub says when this server was set up wrongly. The person can do nothing about it but tell.
SAID['Not Found'] = SAID.incorrect_client_credentials = 'GitHub doesn’t know this server. That is a mistake of whoever runs it, and not yours. Until it is mended, a token can be pasted in instead, in Settings.';
const overtakenBy = () => failure('ended', 'Something newer was done about the GitHub account meanwhile.');
const inWords = (error) => SAID[error] ?? `GitHub wasn’t connected. It said “${String(error).replace(/_/g, ' ')}”.`;

/** A timer that keeps nothing alive but the page: tests in Node end without waiting for it. */
const later = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  timer.unref?.();
  return timer;
};

/**
 * @param {object} os
 * @param {object} store from secrets.js
 * @param {{ withdraw: () => Promise<void> }} on takes the account away from every app that had it
 * @param {object} [page] what of the browser it uses. Tests bring their own
 */
export function createAccount(os, store, { withdraw }, page = globalThis) {
  const listeners = new Set();
  let app = false;
  let waiting = null;
  let timer = null;
  let tries = 0;
  let renewing = null;
  let closeNotice = null;
  let came = null;
  let cameAt;
  /** How many tokens have come back from GitHub's page. */
  let arrivals = 0;

  const about = () => store.about();
  const connected = () => Boolean(store.get('github'));
  /** A token without a name is one from before names were kept, or GitHub hasn't said yet. */
  const state = () => ({ account: connected() ? about().account ?? 'your account' : null, app });
  let told = '';
  function tell() {
    const now = JSON.stringify([state(), store.get('github')]);
    if (now === told) return;
    told = now;
    for (const fn of [...listeners]) try { fn(state()); } catch (error) { console.error(error); }
  }

  // --- What GitHub's own service says

  async function ask(path, token) {
    try {
      const response = await page.fetch(`${API}${path}`, {
        headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      return { status: response.status, body: response.ok ? await response.json() : null };
    } catch {
      return { status: 0, body: null };
    }
  }

  /** Whose a token is. It fails with a sentence that never holds the token. */
  async function whose(token) {
    if (!/^[\x21-\x7e]+$/.test(token)) throw failure('bad_input', 'That doesn’t look like a token. A token is one word without spaces.');
    const { status, body } = await ask('/user', token);
    if (!status) throw failure('failed', 'GitHub couldn’t be reached. Check the internet connection and try again.');
    if (status === 401) throw failure('not_allowed', 'GitHub doesn’t accept this token. Check that you copied all of it and that it hasn’t expired.');
    if (!body?.login) throw failure('failed', `GitHub wouldn’t say whose token this is (error ${status}). Try again in a little while.`);
    return String(body.login);
  }

  /** Tries a token, and keeps it only if it works, and only if nothing newer has been done while it was tried. */
  async function take(token, overtaken, { by = 'token', renew = null, ends = null, known } = {}) {
    const account = await whose(token);
    if (overtaken()) throw overtakenBy();
    const before = about().account;
    // The apps were allowed to use somebody's account, and this is somebody else's.
    if (before && before !== account) await withdraw();
    if (overtaken()) throw overtakenBy();
    store.setGithub({ token, renew, about: { account, by, ends, known: known ?? about().known ?? false } });
    tries = 0;
    closeNotice?.();
    closeNotice = null;
    schedule();
    tell();
  }

  // --- Connecting

  function settle(error) {
    const mine = waiting;
    waiting = null;
    if (!mine) return false;
    clearTimeout(mine.timer);
    if (error) mine.reject(error);
    else mine.resolve();
    return true;
  }

  /**
   * What came back from GitHub, by way of the server's page.
   * @param {{ id: string, by: string }} [at] what was newest when it came
   */
  async function received(answer, at = store.press()) {
    if (!answer || typeof answer !== 'object') return;
    const good = !answer.error && typeof answer.token === 'string';
    const mine = good ? ++arrivals : arrivals;
    // It counts only if going to GitHub is still the newest thing that was asked for.
    const overtaken = () => at?.by !== 'app' || store.press()?.id !== at.id || mine !== arrivals;
    if (overtaken()) return;
    try {
      if (!good) throw failure(answer.error === 'access_denied' ? 'not_allowed' : 'failed', inWords(answer.error ?? 'nothing'));
      await take(answer.token, overtaken, { by: 'app', renew: answer.renew ?? null, ends: answer.ends ?? null, known: true });
      settle();
    } catch (error) {
      if (overtaken()) return;
      // Another tab may have asked, and says it there. After going there itself, nobody waits in this page any more.
      if (!settle(error) && came) notice(error.message);
    }
  }

  /**
   * Straight from a click, because it opens a window. Nothing says when that window is closed, so it can be asked for
   * again as long as nothing has come back.
   * @param {{ choose?: boolean }} [how] true to choose projects. Otherwise it only signs in, and the server's page goes on to where projects are chosen if there are none yet
   */
  async function connect({ choose } = {}) {
    if (page.navigator?.userActivation && !page.navigator.userActivation.isActive) throw failure('not_allowed', 'Only the person can connect an account. Ask them to press Connect GitHub.');
    if (!app) throw failure('not_ready', SAID.not_ready);
    const address = `${SERVER}start${choose ? '?choose=1' : ''}`;
    const press = store.newPress('app');
    page.sessionStorage?.removeItem(NAME);
    const [width, height] = [Math.min(980, page.screen?.availWidth ?? 980), Math.min(820, page.screen?.availHeight ?? 820)];
    const small = page.open(address, '_blank', `popup,width=${width},height=${height}`);
    if (!waiting) {
      waiting = {};
      waiting.promise = new Promise((resolve, reject) => Object.assign(waiting, { resolve, reject }));
      waiting.promise.catch(() => {});
    }
    const { promise } = waiting;
    clearTimeout(waiting.timer);
    waiting.timer = later(() => settle(failure('timed_out', 'Nothing came back from GitHub’s page for ten minutes. Try it again.')), PATIENCE);
    if (!small) await goThere(address, press);
    return promise;
  }

  /** The browser has blocked the small window. */
  async function goThere(address, press) {
    try {
      await os.files.save();
    } catch (error) {
      if (store.press()?.id === press) settle(failure('failed', `The browser blocked GitHub’s window, and this page can’t go there itself, because your work couldn’t be saved. ${error.message}`));
      return;
    }
    // The person may have done something else while the work was saved, and then the page stays.
    if (store.press()?.id !== press) return;
    const { pathname, search } = page.location;
    page.sessionStorage.setItem(LEFT, pathname + search);
    page.sessionStorage.setItem(NAME, JSON.stringify({ gone: true }));
    page.location.assign(address);
  }

  /** Back from there, before anybody has looked at the address. */
  function comeBack() {
    const { sessionStorage: kept, location, history } = page;
    if (!kept) return;
    const text = kept.getItem(NAME);
    const left = kept.getItem(LEFT);
    kept.removeItem(NAME);
    kept.removeItem(LEFT);
    if (!text) return;
    let answer = null;
    try { answer = JSON.parse(text); } catch { /* not ours */ }
    if (!answer || answer.gone) return; // it left, and came back without an answer
    came = answer;
    cameAt = store.press();
    if (left?.startsWith('/') && !left.startsWith('//') && location.pathname + location.search !== left) history.replaceState(history.state, '', left);
  }

  // --- Staying connected

  function schedule() {
    clearTimeout(timer);
    timer = null;
    const { ends } = about();
    if (!store.get('github-renew') || !ends) return;
    // Half a minute after the first failure, then twice as long each time, and an hour at most.
    const wait = tries ? Math.min(60 * MINUTE, (MINUTE / 2) * 2 ** (tries - 1)) : ends - EARLY - Date.now();
    timer = later(() => { renewNow(store.get('github')); }, Math.max(0, wait));
  }

  /**
   * Gets a new token in the place of `old`. Of several tabs only one does it, and the others find it done.
   * @returns {Promise<boolean>} whether there is a new one
   */
  function renewNow(old) {
    renewing ??= (page.navigator?.locks ? page.navigator.locks.request(LOCK, () => renew(old)) : renew(old))
      .catch(() => false).finally(() => { renewing = null; schedule(); tell(); });
    return renewing;
  }
  async function renew(old) {
    if (store.get('github') !== old) return connected();
    const word = store.get('github-renew');
    if (!word) return false;
    let status = 0;
    let answer = null;
    try {
      const response = await page.fetch(`${SERVER}renew`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ renew: word }), signal: AbortSignal.timeout(30_000),
      });
      ({ status } = response);
      answer = await response.json();
    } catch { /* It is tried again later. */ }
    // Disconnected meanwhile, or connected as somebody else.
    if (store.get('github-renew') !== word) return false;
    if (answer?.token) {
      tries = 0;
      store.setGithub({ token: answer.token, renew: answer.renew ?? null, about: { ...about(), ends: answer.ends ?? null } });
      return true;
    }
    if (status === 400) over();
    else tries += 1;
    return false;
  }

  /** GitHub has ended it. What the person allowed stays, for when it is connected again. */
  function over() {
    store.setGithub({ token: null, renew: null, about: { ...about(), ends: null, over: true } });
    sayOver();
    schedule();
    tell();
  }
  function sayOver() {
    const { account } = about();
    notice(`GitHub has ended the connection${account ? ` to the account ${account}` : ''}, so it has to be connected again. ${WHERE}`);
  }

  /** The token that is good now, or nothing. */
  async function fresh() {
    const token = store.get('github');
    const { ends } = about();
    if (!token || !ends || !store.get('github-renew') || ends - Date.now() > EARLY) return token;
    // One that still works is used while GitHub can't be reached.
    if (tries && ends > Date.now() + MINUTE) return token;
    await renewNow(token);
    const now = store.get('github');
    return now && (about().ends ?? Infinity) > Date.now() ? now : undefined;
  }

  /** Asks with the token. If GitHub doesn't take it, it is renewed once, and otherwise the connection is over. */
  async function askAsMe(path) {
    const token = await fresh();
    if (!token) throw failure('not_allowed', connected() ? 'GitHub couldn’t be reached to renew the connection. Try again in a little while.' : 'No GitHub account is connected.');
    let used = token;
    let answer = await ask(path, token);
    if (answer.status === 401 && store.get('github') === token) {
      if (store.get('github-renew')) {
        if (await renewNow(token)) answer = await ask(path, used = store.get('github'));
      } else over();
    }
    return { ...answer, token: used };
  }
  async function need(path) {
    const { status, body } = await askAsMe(path);
    if (body) return body;
    if (!connected()) throw failure('not_allowed', 'GitHub has ended the connection. Connect it again.');
    throw failure('failed', status ? `GitHub wouldn’t say which projects there are (error ${status}). Try again in a little while.` : 'GitHub couldn’t be reached. Check the internet connection and try again.');
  }

  /** Every page of a list. */
  async function all(path, name) {
    const items = [];
    for (let n = 1; ; n += 1) {
      const body = await need(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${n}`);
      const some = (name ? body[name] : body) ?? [];
      items.push(...some);
      if (some.length < 100) return items;
    }
  }

  /** The projects that were chosen, the last changed first. */
  async function projects() {
    // Only an app's token knows about choosing. One that was pasted in sees the projects it was made for.
    const found = about().by !== 'app'
      ? await all('/user/repos?sort=pushed')
      : (await Promise.all((await all('/user/installations', 'installations')).map(({ id }) => all(`/user/installations/${id}/repositories`, 'repositories')))).flat();
    const list = new Map(found.map((one) => [one.full_name, { name: one.full_name, about: one.description ?? '', address: one.html_url ?? `https://github.com/${one.full_name}`, changed: one.pushed_at ?? one.updated_at ?? null }]));
    return [...list.values()].sort((a, b) => String(b.changed ?? '').localeCompare(String(a.changed ?? '')) || a.name.localeCompare(b.name));
  }

  // --- A key for `git`

  /** Whether a key for one project alone can be made. One that was pasted in can't be made narrower. */
  const narrowable = () => about().by === 'app';

  /**
   * The key that `git` gets: our server asks GitHub for one that is good for this project alone.
   * @returns {Promise<{ token: string, ends?: number, narrow: boolean } | null>} nothing without an account
   */
  async function keyFor(project, send) {
    const token = await fresh();
    if (!token) return null;
    if (!narrowable()) return { token, narrow: false };
    const before = store.press()?.id;
    let answer = null;
    try {
      answer = await (await page.fetch(`${SERVER}narrow`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, project, send }), signal: AbortSignal.timeout(30_000),
      })).json();
    } catch { /* said below */ }
    // Disconnected or connected anew meanwhile: a key made out of the old token is nobody's to give.
    if (store.press()?.id !== before) return null;
    if (typeof answer?.token !== 'string') {
      look(); // GitHub may have ended the connection, and then that is said
      throw failure('failed', answer
        ? `GitHub made no key for ${project}, so \`git\` got none. If the project isn’t among those you chose at GitHub, Choose others in Settings adds it.`
        : `Our server couldn’t be asked for a key for ${project}, so \`git\` got none. Try it again in a little while.`);
    }
    return { token: answer.token, ends: answer.ends ?? undefined, narrow: true };
  }

  // --- What is said about it

  /** A notice with the button that connects it. The button is for the person alone. */
  function notice(text, then, bad = true) {
    closeNotice?.();
    const press = app
      ? () => {
        connect().then(then, (error) => { if (error.code !== 'ended') notice(error.message, then); });
        // Somebody may close that window without an answer, and nothing says so. Then the button has to be there still.
        notice(text, then, bad);
      }
      : () => os.controls.do('open', { screen: 'settings', about: 'github' }, { by: 'person' });
    closeNotice = os.desktop.notice({ text, bad, button: app ? 'Connect GitHub' : 'Open Settings', person: true, press });
    return () => closeNotice?.();
  }

  /** Whether the token still works, and whose it is. */
  function look() {
    return askAsMe('/user').then(({ body, token }) => {
      // Another token may have taken its place while GitHub was asked, and then this says nothing about it.
      if (!body?.login || store.get('github') !== token || about().account === body.login) return;
      store.setGithub({ about: { ...about(), account: String(body.login) } });
      tell();
    }, () => {});
  }

  async function findApp(again = 0) {
    try {
      app = (await (await page.fetch(SERVER, { cache: 'no-store' })).json()).ready === true;
      tell();
    } catch {
      if (again < 5) later(() => findApp(again + 1), MINUTE / 2);
    }
  }

  return {
    state,
    connected,
    connect,
    fresh,
    narrowable,
    keyFor,
    notice,
    WHERE,
    projects,
    async useToken(text) {
      const token = String(text ?? '').trim();
      if (!token) throw failure('bad_input', 'Paste the token first.');
      const press = store.newPress('token');
      const overtaken = () => store.press()?.id !== press;
      try {
        await take(token, overtaken);
      } catch (error) {
        // Whatever GitHub's page may still bring was asked for before this.
        if (!overtaken()) settle(failure('ended', 'A token was tried instead.'));
        throw error;
      }
      settle();
    },
    async disconnect() {
      store.newPress('off');
      settle(failure('ended', 'GitHub was disconnected.'));
      store.setGithub({ token: null, renew: null, about: { known: about().known ?? false } });
      closeNotice?.();
      schedule();
      await withdraw();
      tell();
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    comeBack,
    /** Somebody has put another token in its place. */
    changed() { settle(); schedule(); tell(); look(); },
    begin() {
      const channel = page.BroadcastChannel && new page.BroadcastChannel(NAME);
      channel?.addEventListener('message', ({ data }) => received(data));
      // Another tab has renewed, connected or disconnected it.
      page.addEventListener?.('storage', ({ key }) => {
        if (key !== null && key !== store.KEY) return;
        // Another tab has done something newer than going to GitHub from here.
        if (waiting && store.press()?.by !== 'app') settle(connected() ? undefined : overtakenBy());
        const was = JSON.parse(told)[1];
        schedule();
        tell();
        if (was && !connected() && about().over) sayOver();
        if (!was && connected()) closeNotice?.();
      });
      const known = findApp();
      if (came) { const answer = came; known.then(() => received(answer, cameAt)); } else if (connected()) {
        schedule();
        // It may have been ended at GitHub since the last time.
        look();
      }
      told = JSON.stringify([state(), store.get('github')]);
    },
  };
}
