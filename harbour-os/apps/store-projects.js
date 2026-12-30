// Built from canon/harbour-os/apps.md, "Your projects": that part of the Store.

import { bytes, h, picture } from './dom.js';
import { letterIcon } from './icons.js';
import { placeOf } from './projects.js';
import { readSource } from './source.js';

const MANY = 10;

/** @returns {{ draw: () => void, end: () => void }} */
export function drawProjects({ os, projects, installer, memory, act, press, tell, install, say, row, progress }, place, part) {
  const { github } = os.permissions;
  const { state } = projects;
  const field = h('input', { type: 'text', 'aria-label': 'Find one of your projects', placeholder: 'Find one of them', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', value: memory.project ?? '', oninput: () => { memory.project = field.value; draw(); } });
  const head = h('div.apps-head', {}, h('h2', {}, 'Your projects'), field);
  const list = h('div', {});
  const paint = part(list);
  place.append(head, list);

  // What happens to the list and to each project, as it changes.
  const facts = () => ({ list: state.list, jobs: new Map((state.list ?? []).map(({ name }) => [name, { ...projects.job(name) }])) });
  let was = facts();
  function sayChanges() {
    const now = facts();
    if (!was.list && now.list) tell(`Your projects are listed: ${now.list.length}.`, 'projects');
    for (const [name, { stage, error }] of now.jobs) {
      const old = was.jobs.get(name) ?? {};
      if (old.stage === stage && old.error === error) continue;
      if (stage) tell(`${name}: ${stage}`, name);
      else if (error) tell(`${name}: ${error}`, name);
      else if (old.error) tell(`Dismissed: ${name}.`, name);
      else if (projects.there(name)?.ours) tell(`${name} is in ${placeOf(name)}.`, name);
      else tell(`${name} was not fetched.`, name);
    }
    was = now;
  }

  // Whether a project can be started takes a question or two to GitHub, so only for those in sight.
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) projects.askWhetherItStarts(target.project);
  }, { rootMargin: '200px' });

  async function connect() {
    say();
    if (!github.state().app) return void act('open', { screen: 'settings', about: 'github' });
    const mine = memory.connecting = {};
    const done = github.connect(); // straight from the click, because it opens a window
    draw();
    try { await done; } catch (error) { if (error.code !== 'ended') say(error.message); }
    if (memory.connecting === mine) memory.connecting = null;
    draw();
  }

  function line(project) {
    const { name, about } = project;
    const job = projects.job(name);
    const here = projects.there(name);
    const { key, text } = readSource(`github:${name}`);
    const app = os.records.all('apps').find((one) => one.source !== 'built-in' && readSource(one.source).key === key);
    const installing = installer.get(key);
    const path = placeOf(name);
    const button = (words, onclick, kind = 'button') => h(kind, { type: 'button', 'aria-label': `${words}: ${name}`, onclick }, words);
    const toFiles = () => press('open', { screen: 'files', about: path });
    const toCanon = () => { tell(`Opening ${name} in Canon.`, name); projects.openInCanon(project); };
    const buttons = [];
    if (!job?.stage) {
      buttons.push(here ? button(app ? 'Open in Files' : 'Open', toFiles) : button('Get', () => projects.get(project)));
      if (here?.canon) buttons.push(button('Open in Canon', toCanon, 'button.primary'));
    }
    if (app) buttons.push(button('Open', () => press('open', { app: app.id })));
    else if (projects.starts(project) && !installing) buttons.push(button('Install', () => install(text)));
    const below = [];
    if (job?.stage) below.push(h('div.apps-below', {}, h('span.apps-busy', { 'aria-hidden': 'true' }), h('span.apps-grow', {}, job.stage), h('button', { type: 'button', 'aria-label': `Cancel: ${name}`, onclick: job.cancel }, 'Cancel')));
    if (job?.error) below.push(h('div.apps-below.apps-failed', { role: 'alert' }, h('span.apps-grow', {}, job.error), h('button', { type: 'button', 'aria-label': `Dismiss: fetching ${name}`, onclick: () => projects.dismiss(name) }, 'Dismiss')));
    if (installing) below.push(progress(installing));
    const facts = !here ? null : here.ours ? ['It is in ', h('code', {}, path), '.'] : ['Something else is called ', h('code', {}, path), ' already, so it can’t be fetched there.'];
    // Beside Install: how large GitHub says that it is.
    const large = !app && !installing && projects.starts(project) && projects.size(project);
    const element = row({ icon: h('span.apps-icon', { 'aria-hidden': 'true' }, picture(letterIcon(name, name.split('/')[1]))), name, about, facts: large ? [`To install: about ${bytes(large)}. `, facts] : facts, buttons, below });
    element.project = project;
    return element;
  }

  function draw() {
    const { account, app } = github.state();
    const all = state.list ?? [];
    const words = field.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    field.hidden = account === null || all.length <= MANY;
    const shown = field.hidden ? all : all.filter((one) => words.every((word) => `${one.name} ${one.about}`.toLowerCase().includes(word)));
    const facts = shown.map((one) => {
      const { key } = readSource(`github:${one.name}`);
      const job = installer.get(key);
      return [one, projects.job(one.name), projects.there(one.name), projects.starts(one), projects.size(one), job && [job.state, job.stage, job.error?.message], os.records.all('apps').some((own) => own.source !== 'built-in' && readSource(own.source).key === key)];
    });
    paint([account, app, Boolean(memory.connecting), state.asking && !state.list, state.failed, words, all.length, facts], () => {
      if (account === null) {
        return [
          h('p', {}, 'Connect GitHub to list your projects here and fetch them with git, which reaches GitHub through the server of this Harbour OS, encrypted from this tab to GitHub, so the server can’t read it.'),
          h('button.primary', { type: 'button', 'data-person': '', onclick: connect }, 'Connect GitHub'),
          memory.connecting && h('p.muted.apps-after', { role: 'status' }, 'Waiting for GitHub’s page. Its window closes when you are done there.'),
        ];
      }
      if (state.failed) return [h('p.apps-message', { role: 'alert' }, state.failed), h('button', { type: 'button', 'aria-label': 'Try again: your projects', onclick: () => { tell('Asking GitHub for your projects.', 'projects'); projects.load(true); } }, 'Try again')];
      if (!state.list) return h('p.muted', { role: 'status' }, h('span.apps-busy', { 'aria-hidden': 'true' }), 'Asking GitHub for them.');
      if (!all.length) {
        return [h('p', {}, `No project of ${account} was chosen for this.`), app && h('button', { type: 'button', 'data-person': '', onclick: () => github.connect({ choose: true }).catch((error) => { if (error.code !== 'ended') say(error.message); }) }, 'Choose projects')];
      }
      if (!shown.length) return h('p.muted', {}, 'None of them has these words in its name or in what it says about itself.');
      return h('ul.apps-rows', {}, shown.map(line));
    });
    seen.disconnect();
    for (const one of list.querySelectorAll('.apps-row')) seen.observe(one);
  }

  const wake = () => { if (document.visibilityState === 'visible') { projects.load(); projects.look(); } };
  let waiting = 0;
  const changed = () => { clearTimeout(waiting); waiting = setTimeout(() => projects.look(), 500); };
  const ends = [
    projects.on(() => { draw(); sayChanges(); }),
    github.on(() => projects.load(true)),
    os.runtime.files.watch?.('/home/me', changed),
  ];
  // Somebody may come back from GitHub's page, where other projects were chosen.
  addEventListener('focus', wake);
  wake();
  draw();
  return { draw, end() { clearTimeout(waiting); seen.disconnect(); removeEventListener('focus', wake); for (const end of ends) end?.(); } };
}
