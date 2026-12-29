// Activity: what is running now, and what happened, newest first. Page: desktop/activity.md.
import { h } from './dom.js';
import { drawRunning } from './running.js';

const KINDS = [['', 'Everything'], ['program', 'Programs'], ['page', 'Errors in pages'], ['install', 'Installs'], ['question', 'Questions'], ['site', 'Refused requests'], ['file', 'Files handed out'], ['action', 'Actions by an AI']];

/**
 * What can be done about a request that a site refused: `allow` it through our server, `look` at the sites, or nothing.
 * `state` is that of Permissions' `sites`. A line about a site that isn't there leaves nothing to do.
 */
export function remedy(line, state) {
  if (line.type !== 'site' || !line.site || !state || !/refuses web pages/.test(line.text)) return null;
  const { choice, only = [], except = [], server = [], owner } = state;
  if (!server.length) return null; // the server has no relay
  const reaches = owner || server.includes(line.site);
  const given = choice === 'all' || (choice === 'only' && only.some((one) => one.host === line.site)) || (choice === 'except' && !except.includes(line.site));
  if (reaches && given) return null; // it goes through by now
  return reaches && choice !== 'none' ? 'allow' : 'look';
}

export function drawActivity(d, element) {
  const { records, permissions } = d.os;
  const sites = permissions?.sites;
  let kind = '', waiting = false;
  const filters = h('div.desktop-filters', { role: 'group', 'aria-label': 'Show' }, KINDS.map(([name, text]) =>
    h('button', { 'aria-pressed': String(name === kind), onclick: (event) => {
      kind = name;
      for (const one of filters.children) one.setAttribute('aria-pressed', String(one === event.currentTarget));
      draw();
    } }, text)));
  const list = h('ol.desktop-activity-list');
  const now = h('div');
  element.append(h('div.desktop-activity', {}, h('h1', {}, 'Activity'), now, h('h2', {}, 'What has happened'), filters, list));
  const endRunning = drawRunning(d, now);

  const day = (at) => new Date(at).toDateString();
  const rows = new Map(); // by id, so that a line that is there already isn't made again
  function row(line) {
    const from = typeof line.from === 'string' ? line.from : line.from?.name || { assistant: 'Assistant', script: 'A script', outside: 'An AI' }[line.from?.by] || '';
    const can = remedy(line, sites?.state());
    const key = `${line.text} ${line.times} ${line.at} ${from} ${can}`;
    const old = rows.get(line.id);
    if (old?.key === key) return old.element;
    const time = new Date(line.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const one = h('li', { data: { type: line.type } },
      h('time.muted', { dateTime: new Date(line.at).toISOString(), title: new Date(line.at).toLocaleString() }, time),
      h('span', {}, line.type === 'site' || line.type === 'file' ? marked(line.text) : line.text, from ? h('small.muted', {}, ` ${from}`) : null),
      can ? button(can, line.site) : null,
      line.times > 1 ? h('b.desktop-count', { title: `${line.times} times` }, `${line.times}×`) : null);
    rows.set(line.id, { key, element: one });
    return one;
  }
  // A name between backticks is an address, and those are in monospace.
  const marked = (text) => text.split('`').map((part, at) => (at % 2 ? h('code', {}, part) : part));
  // What is let through our server is for the person alone to say: an AI reads it and can't change it.
  function button(can, host) {
    if (can === 'look') return h('button', { onclick: () => d.act('open', { screen: 'settings', about: 'sites' }) }, 'Look at the sites');
    return h('button', { data: { person: '' }, 'aria-label': `Allow it through our server: ${host}`, onclick: () => allow(host) }, 'Allow it through our server');
  }
  async function allow(host) {
    const { choice, only, except } = sites.state();
    try {
      if (choice === 'except') await sites.set({ except: except.filter((one) => one !== host) });
      else await sites.set({ only: [...only, { host, apps: [] }] });
      d.said(`${host} goes through our server now`);
    } catch (error) { d.notices.notice({ text: error.message, bad: true }); }
    draw();
  }
  function draw() {
    waiting = false;
    const all = records.all('activity').filter((line) => !kind || line.type === kind).slice(-500).reverse().sort((a, b) => b.at - a.at);
    const parts = [];
    let last = day(Date.now());
    for (const line of all) {
      if (day(line.at) !== last) { last = day(line.at); parts.push(h('li.desktop-day', {}, h('h3', {}, new Date(line.at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })))); }
      parts.push(row(line));
    }
    list.replaceChildren(...(parts.length ? parts : [h('li.desktop-nothing.muted', {}, kind ? 'Nothing of this kind has happened yet.' : 'Nothing has happened yet.')]));
  }
  draw();
  const end = records.on(({ kind: what }) => {
    if (what !== 'activity' || waiting) return;
    waiting = true;
    setTimeout(draw, 100);
  });
  const endSites = sites?.on?.(() => draw());
  return () => { endRunning(); end(); endSites?.(); element.replaceChildren(); };
}
