// Built from canon/harbour-os/settings.md, "GitHub": connecting the one account there is, and what is shown of it.
// Connecting itself, and keeping it connected, is done by Permissions. All of it is for the person alone.

import { el, painter, focus } from './dom.js';
import { describe } from './keys.js';
import { dots, listed } from './words.js';

const WHERE = 'GitHub refuses web pages, so git reaches it through the server of this Harbour OS, encrypted from this tab to GitHub, so the server can’t read it.';
const NOWHERE = 'GitHub refuses web pages, and the server of this Harbour OS passes nothing on to it. Your projects can still be fetched, straight from GitHub’s own service for programs, but git push can’t send anything.';
const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';
const PERSON = { by: 'person' };
const outside = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', 'data-person': true }, text);

export function githubSection(context) {
  const { os, shared, onEnd, why, tell } = context;
  const { github, secrets } = os.permissions;
  const host = el('div', { class: 'settings-connect' });
  const problem = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
  const paint = painter(host);
  const now = { sure: false, token: false, gone: false, relayed: true };
  let ended = false;
  let turn = 0;

  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
  };
  const button = (text, name, onclick, more = {}) => el('button', { type: 'button', 'data-person': true, 'data-focus': name, onclick, ...more }, text);

  async function refresh() {
    const mine = ++turn;
    try {
      const { account, app } = github.state();
      const apps = os.records.all('apps');
      const value = account === null ? null : await secrets.get('github');
      if (ended || mine !== turn) return;
      const may = account === null ? [] : (await github.git?.()) ?? [];
      if (ended || mine !== turn) return;
      const facts = {
        account, app, ...now,
        shown: value ? dots(value) : null,
        users: describe(['github'], apps)[0].users,
        may, connecting: shared.connecting, relayed: now.relayed || os.permissions.sites.state().owner,
      };
      paint(facts, () => (account === null ? connectView(facts) : accountView(facts)));
    } catch (error) {
      say(why(error));
    }
  }

  // --- Not connected

  function connectView({ app, token, connecting, gone, relayed }) {
    return [
      gone ? el('p', { role: 'status' }, 'It is forgotten here. GitHub keeps the permission until you take it away there: for the app under ',
        outside('https://github.com/settings/installations', 'Installed GitHub Apps'), ', and for a token that you made under ',
        outside('https://github.com/settings/personal-access-tokens', 'Personal access tokens'), '.') : null,
      el('p', {}, 'With your GitHub account, the Store can list and install your projects, also the private ones, and git can use those that you allow it.'),
      el('p', { class: 'settings-warning' }, relayed ? WHERE : NOWHERE),
      app ? el('div', { class: 'settings-buttons' },
        button('Connect GitHub', 'connect', () => connect(), { class: 'primary' }),
        token ? null : button('Use a token instead', 'token', () => { now.token = true; refresh().then(() => host.querySelector('.settings-token')?.focus()); })) : null,
      connecting ? el('p', { class: 'muted', role: 'status' }, 'Waiting for GitHub’s page. Its window closes when you are done there.') : null,
      token || !app ? tokenView(app) : null,
    ];
  }

  async function connect(how) {
    say('');
    const mine = shared.connecting = {};
    // Straight from the click, because it opens a window.
    const done = github.connect(how);
    now.gone = false;
    refresh();
    try {
      await done;
      tell('GitHub connected.');
    } catch (error) {
      // GitHub's page for choosing may never answer, so ten minutes without a word are nothing wrong there.
      if (error?.code !== 'ended' && !(how?.choose && error?.code === 'timed_out')) say(why(error));
    }
    if (shared.connecting === mine) shared.connecting = null;
    shared.emit('keys');
  }

  function tokenView(app) {
    const field = el('input', { type: 'password', class: 'settings-token', 'data-person': true, autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste the token here', 'aria-label': 'GitHub token' });
    const go = el('button', { type: 'submit', class: app ? '' : 'primary', 'data-person': true }, 'Connect with it');
    const note = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
    return el('div', {},
      el('p', {}, outside(TOKEN_PAGE, 'Make a token on GitHub'), '. A “fine-grained” one is enough, one that can only read and write the projects you choose. Under “Repository access” choose them, and under “Permissions” give it “Contents: Read and write” and nothing more.'),
      el('form', {
        class: 'settings-form',
        onsubmit: async (event) => {
          event.preventDefault();
          const token = field.value.trim();
          if (!token) return field.focus();
          note.hidden = true;
          say('');
          go.disabled = true;
          go.textContent = 'Trying it…';
          try {
            await github.useToken(token);
            tell('GitHub connected.');
            field.value = '';
            Object.assign(now, { token: false, gone: false });
            say('');
            await refresh();
          } catch (error) {
            note.textContent = `${why(error).split(token).join('••••')} The token wasn’t kept.`;
            note.hidden = false;
          } finally {
            go.disabled = false;
            go.textContent = 'Connect with it';
          }
        },
      }, field, go), note);
  }

  // --- Connected

  function accountView({ account, app, shown, users, may, relayed, sure }) {
    return [el('div', { class: 'settings-account' }, el('div', { class: 'settings-row settings-key', 'data-key': 'github' },
      el('div', { class: 'settings-about' },
        el('strong', {}, 'GitHub', el('span', { class: 'settings-badge' }, `connected as ${account}`)),
        el('span', { class: 'muted' }, describe(['github'], [])[0].purpose),
        shown ? el('code', { class: 'settings-secret' }, shown) : el('span', { class: 'muted' }, 'GitHub can’t be reached now to renew the connection. It is tried again by itself.'),
        users.length ? el('span', { class: 'muted' }, `May be used by ${listed(users)}.`) : null,
        relayed ? null : el('span', { class: 'muted' }, NOWHERE)),
      sure
        ? el('div', { class: 'settings-confirm' },
          el('p', {}, `Disconnect it? git can’t use it any more${users.length ? `, and neither can ${listed(users)}` : ''}. A program that is running with it keeps it until it stops.`),
          el('div', { class: 'settings-buttons' },
            button('Disconnect it', 'sure', disconnect, { class: 'settings-danger', 'aria-label': 'Disconnect it: GitHub' }),
            button('Keep it', 'keep', () => ask(false), { 'aria-label': 'Keep it: GitHub' })))
        : el('div', { class: 'settings-buttons' },
          button('Your projects', 'projects', () => os.controls.do('open', { screen: 'store', about: 'your-projects' }, PERSON)),
          app ? button('Choose others', 'choose', () => connect({ choose: true })) : null,
          button('Disconnect', 'disconnect', () => ask(true), { 'aria-label': 'Disconnect GitHub' })))), ...mayView(may)];
  }

  // --- What `git` may do

  function mayView(may) {
    return [
      el('h3', {}, 'What git may do'),
      may.length
        ? el('ul', { class: 'settings-list' }, may.map(({ project, send }) => el('li', { class: 'settings-row', 'data-project': project },
          el('div', { class: 'settings-about' }, el('strong', {}, project), el('span', { class: 'muted' }, send ? 'read and send' : 'read')),
          button('Take back', `back ${project}`, () => takeBack(project), { 'aria-label': `Take back ${project}` }))))
        : el('p', { class: 'muted' }, 'Nothing yet. The first time git needs your account for a project, a question names it.'),
    ];
  }

  async function takeBack(project) {
    say('');
    try {
      await github.takeBack(project);
      tell(`${project} taken back.`);
    } catch (error) {
      say(why(error));
    }
    refresh();
  }

  async function ask(sure) {
    now.sure = sure;
    await refresh();
    focus(host, sure ? 'keep' : 'disconnect');
  }

  async function disconnect() {
    say('');
    try {
      Object.assign(now, { sure: false, gone: true });
      await github.disconnect();
      tell('GitHub disconnected.');
    } catch (error) {
      say(why(error));
    }
    refresh();
  }

  onEnd(() => { ended = true; });
  onEnd(github.on(() => { if (github.state().account !== null) now.gone = false; refresh(); }));
  onEnd(shared.on((what) => what === 'keys' && refresh()));
  // What `git` may do is a value of the workspace, and an app's yes is in its record.
  onEnd(os.records.on(({ kind }) => { if (kind === 'apps' || kind === 'values') queueMicrotask(refresh); }));
  os.starting.relay().then((hosts) => { now.relayed = hosts.includes('github.com'); refresh(); }, () => {});
  const element = el('div', { 'data-person': true }, host, problem);
  element.addEventListener('pointerenter', refresh);
  refresh();
  return element;
}
