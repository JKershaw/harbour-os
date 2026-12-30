// What windows do with the pages that programs serve. Pages: programs.md ("Whose page is it?"), desktop/windows.md, parts.md.
import { h, errorOf } from './dom.js';

const ALIVE = new Set(['starting', 'running', 'stopping']);
const LOCAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])$/;
const SOON = 10000; // a port that opens so soon after a press in a page is what that led to
const WAIT = 2000; // how long a page that is on its way is waited for
const SPEAK = 1000; // how long a page that has arrived has to say where it is
const QUIET = 20000; // so long nothing at all comes before **Load the page again** is offered

export function createPages(d) {
  const { os } = d;
  // `kept`: port to the path (with what stands behind `?` and `#`) that its page was opened with. An address belongs to one
  // port of one program, so it is kept here and never with a page, which may go to another port or be made again.
  const runs = new Map(); // program id: { ports: Map(port, address), kept: Map(port, path), opened: Map(port, time), served, since }
  const paths = new Map(); // port: the path asked for while nothing was served there, until a program serves it
  const waiting = new Set(); // { port, done }
  const signIns = new Map(); // program id: the port that is a way back and not a page

  /** A terminal keeps its window for itself, but not one that `open` started to show a page. */
  const isTerminal = (record) => record.app === 'terminal' && record.opened !== 'page';

  const runOf = (record) => {
    let run = runs.get(record.id);
    if (!run) {
      const app = os.records.get('apps', record.app);
      run = { ports: new Map(), kept: new Map(), opened: new Map(), served: !isTerminal(record) && Boolean(app?.serves), expects: !isTerminal(record) && !record.line && Boolean(app?.serves), shown: false, first: Date.now() };
      runs.set(record.id, run);
    }
    return run;
  };
  const isOpen = (program, port) => runs.get(program)?.ports.has(port);
  const winWith = (program, port) => [...d.windows.map.values()].find((win) => win.program === program && win.page?.port === port);
  /** The window whose page may be on its way to this port. */
  const awaiting = (program, port) => [...d.windows.map.values()].find((win) => win.program === program && win.page?.coming?.ports.includes(port));
  const soon = (page, opened) => page.clicked > 0 && opened >= page.clicked && opened - page.clicked < SOON;

  /** Follows a program's `pages`. */
  function follow(record) {
    const run = runOf(record);
    if (record.state === 'waiting') run.first = Date.now(); // the person takes their time, not the program
    else if (!ALIVE.has(record.state)) run.kept.clear();
    const now = new Map(ALIVE.has(record.state) ? (record.pages ?? []).map((page) => [page.port, page.address]) : []);
    for (const [port, address] of now) if (run.ports.get(port) !== address) run.opened.set(port, Date.now());
    for (const [port, address] of [...run.ports]) {
      if (now.get(port) === address) continue;
      run.ports.delete(port);
      gone(record.id, port, now);
    }
    for (const [port, address] of now) {
      if (run.ports.has(port)) continue;
      run.ports.set(port, address);
      if (paths.has(port)) { run.kept.set(port, paths.get(port)); paths.delete(port); }
      const wait = record.opened === 'page' || (run.served && !isTerminal(record)) ? 0 : 500;
      const opened = Date.now();
      if (wait) setTimeout(() => { if (run.ports.get(port) === address) arrived(record.id, port, opened); }, wait);
      else arrived(record.id, port, opened);
    }
  }

  function arrived(program, port, opened) {
    const record = os.records.get('programs', program);
    if (!record || signIns.get(program) === port || !isOpen(program, port) || winWith(program, port)) return;
    const run = runs.get(program);
    const main = d.windows.main(program);
    const mine = [...d.windows.map.values()].filter((win) => win.program === program && win.page && !win.page.gone);
    // A page that went to this address by itself, or in which somebody pressed something just now, is what led here.
    const went = mine.find((win) => win.page.moved >= opened - 50);
    const led = went ?? mine.filter((win) => opened - win.page.clicked < SOON).sort((a, b) => b.page.clicked - a.page.clicked)[0];
    run.served = true;
    if (went) takeOver(went, port);
    else if (led) {
      awaitPage(led, port);
      d.bringUp(led.id, program);
    } else if (main && !main.page && !isTerminal(record)) show(main, port);
    else d.openExtra(program, port);
    if (isTerminal(record)) d.cameBack(program);
    for (const one of [...waiting]) if (one.port === port) { waiting.delete(one); one.done(true); }
  }

  function gone(program, port, now) {
    const waited = awaiting(program, port);
    if (waited) forgo(waited, port);
    const win = winWith(program, port);
    if (!win) return;
    // A page may be on its way from a port that closes to one that has just opened. It isn't taken away under it.
    const { opened } = runs.get(program);
    const next = [...now.keys()].filter((one) => one !== port && signIns.get(program) !== one && !winWith(program, one) && soon(win.page, opened.get(one)));
    for (const one of next) awaitPage(win, one);
    if (!win.page.coming) drop(win);
  }
  const drop = (win) => { if (win.extra) d.windows.shut(win.id); else leave(win); };

  // **A page that is on its way goes first.** `page.coming` is there as long as the desktop waits for it:
  // { ports: those that it may be going to, until, timer, silent: something has arrived and hasn't said where it is, home }.
  function awaitPage(win, port) {
    const { page } = win;
    const coming = (page.coming ??= { ports: [] });
    if (coming.ports.includes(port)) return;
    coming.ports.push(port);
    coming.until = runs.get(win.program).opened.get(port) + WAIT; // from when it opened, however late it is looked at
    if (!coming.silent) wait(win);
  }
  function wait(win) {
    const { page } = win;
    const { coming } = page;
    clearTimeout(coming.timer);
    coming.timer = setTimeout(() => {
      if (win.page !== page || page.coming !== coming || d.windows.map.get(win.id) !== win) return;
      // It stayed where it was.
      if (takeOver(win, coming.ports.at(-1))) load(win, true);
      win.draw();
    }, Math.max(0, coming.until - Date.now()));
  }
  /** Something has arrived in a frame that is waited for. Of a page without our script nothing more is heard. */
  function something(win) {
    const { page } = win;
    const { coming } = page;
    if (coming.home) return void (coming.home = false); // the page that stayed has said so already
    clearTimeout(coming.timer);
    clearTimeout(coming.silent);
    coming.silent = setTimeout(() => {
      if (win.page === page && page.coming === coming && d.windows.map.get(win.id) === win) takeOver(win, coming.ports.at(-1));
    }, SPEAK);
  }
  /** A page that is waited for says where it is. */
  function says(win, home) {
    const { coming } = win.page;
    // It has gone somewhere else than to a port that `wentTo` knows.
    if (!home) return void takeOver(win, coming.ports.at(-1));
    if (!coming.silent) return void (coming.home = true);
    clearTimeout(coming.silent);
    coming.silent = null;
    wait(win);
  }
  /** The wait is over. Says whether there was one. */
  function settle(page) {
    if (!page.coming) return false;
    clearTimeout(page.coming.timer);
    clearTimeout(page.coming.silent);
    page.coming = null;
    return true;
  }
  /** A port that was waited for has closed, or is no page. */
  function forgo(win, port) {
    const { coming } = win.page;
    coming.ports = coming.ports.filter((one) => one !== port);
    if (coming.ports.length) return;
    settle(win.page);
    if (!isOpen(win.program, win.page.port)) drop(win);
  }
  /** The page goes and the terminal comes back. */
  function leave(win) {
    if (!win.page) return;
    const { page } = win;
    page.gone = true;
    settle(page);
    keepIn(page); clearTimeout(page.silence);
    clearTimeout(page.judge); clearTimeout(page.slide);
    win.page = null;
    win.leaving = page;
    if (os.records.get('windows', win.id)) os.records.change('windows', win.id, { side: 'terminal', loaded: false, errors: [] });
    setTimeout(() => { page.room.remove(); if (win.leaving === page) win.leaving = null; if (d.windows.map.has(win.id)) win.draw(); }, d.still() ? 0 : 360);
    win.draw();
  }

  /** Puts a program's page into a window. */
  function show(win, port) {
    const address = runs.get(win.program)?.ports.get(port);
    if (!address) return;
    const frame = h('iframe.desktop-frame', { title: 'Page', allow: 'cross-origin-isolated *; clipboard-read; clipboard-write; fullscreen; autoplay; gamepad', 'aria-label': 'Page' });
    const room = h('div.desktop-page', {}, frame);
    win.page = { port, address, frame, room, clicked: 0, moved: 0, title: '', expected: 0 };
    frame.style.colorScheme = d.look.now();
    frame.addEventListener('load', () => {
      const page = win.page;
      if (page?.frame !== frame) return;
      if (page.anew) { if (isBlank(frame)) page.anew(); return; }
      came(win);
      // The first arrival after the desktop asked for an address is that one. Any later one is the page's own.
      if (page.whole && page.coming) something(win);
      page.whole = true;
      judge(win);
    });
    load(win);
    win.paper.append(room);
    win.draw();
  }
  // An empty path resolved against an address would take away what stands behind its `#`.
  const addressOf = (program, { port, address }) => { const path = runs.get(program)?.kept.get(port); return (path === undefined ? new URL(address) : new URL(path, address)).href; };
  /** The desktop has asked for a page. If nothing at all comes, the window says so and offers to load it again. */
  function expect(win) {
    const { page } = win;
    came(win);
    page.silence = setTimeout(() => { if (win.page !== page || d.windows.map.get(win.id) !== win) return; page.quiet = true; win.draw(); }, QUIET);
  }
  function came(win) {
    const { page } = win;
    clearTimeout(page.silence);
    if (!page.quiet) return;
    page.quiet = false;
    win.draw();
  }
  function load(win, again = false) {
    const { page } = win;
    keepIn(page);
    if (again) os.records.change('windows', win.id, { loaded: false, errors: [] });
    page.expected = 1; // the next `loaded` is one we asked for
    page.title = again ? page.title : '';
    page.begun = Date.now();
    const url = addressOf(win.program, page);
    const emptied = Boolean(page.anew); // by `fresh`, and going on from there is no step either
    // To another `#` of the same address the browser only moves within the page, and nothing arrives.
    if (!(url.includes('#') && page.url?.split('#')[0] === url.split('#')[0]) || emptied) page.whole = false;
    page.url = url;
    page.anew = null;
    if (!page.whole) expect(win);
    // On a phone and a tablet Back is ours, and setting `src` once more would be a step that it goes to first.
    if ((emptied || (again && d.compact)) && page.frame.contentWindow) page.frame.contentWindow.location.replace(url);
    else page.frame.src = url;
  }

  /** **Load the page again**. To an address with a `#` in it the browser only moves within the page, so the frame is emptied first. */
  function fresh(win) {
    const { page } = win;
    // It is the address that is about to be loaded that counts: the page may have gone to another port since the last one.
    if (!addressOf(win.program, page).includes('#') || !page.frame.contentWindow) return load(win, true);
    keepIn(page);
    expect(win);
    os.records.change('windows', win.id, { loaded: false, errors: [] });
    page.expected = 1;
    page.begun = Date.now();
    clearTimeout(page.judge);
    page.anew = () => load(win, true);
    page.frame.contentWindow.location.replace('about:blank');
  }
  /**
   * Sends a page away before its window closes, so that the browser asks, once, if the page says that something typed into
   * it would be lost (`beforeunload`). Taking a frame out of the document asks nothing. `gone` is called when it has left.
   * One that the person keeps stays as it is, and nothing more is heard.
   */
  function askToLeave(win, gone) {
    const { page } = win;
    const { frame } = page;
    keepIn(page);
    page.anew = null;
    const left = () => { if (!isBlank(frame)) return; keepIn(page); gone(); };
    page.letting = () => frame.removeEventListener('load', left);
    frame.addEventListener('load', left);
    frame.contentWindow.location.replace('about:blank');
  }
  /** It isn't waited for any more to leave. */
  function keepIn(page) { page.letting?.(); page.letting = null; }
  /** The frame has emptied itself for `fresh` or `askToLeave`. A program's page is on another site, so this fails there. */
  const isBlank = (frame) => { try { return frame.contentWindow.location.href === 'about:blank'; } catch { return false; } };

  // A page in HTML says itself that it has loaded. Of anything else the browser only says that something has arrived.
  function judge(win) {
    const { page } = win;
    if (!page) return;
    clearTimeout(page.judge);
    page.judge = setTimeout(() => { if (win.page === page && !os.records.get('windows', win.id)?.loaded) loaded(win); }, 1000);
  }
  /** `home`: the page says that it is still on its port, so it hasn't gone anywhere. */
  function loaded(win, title, home) {
    const { page } = win;
    if (!page) return;
    clearTimeout(page.judge);
    came(win);
    const record = os.records.get('windows', win.id);
    if (!record) return;
    if (title !== undefined) page.title = title;
    const change = { loaded: true };
    if (page.expected) page.expected = 0;
    else {
      if (!home) page.moved = Date.now();
      // The page went somewhere or loaded itself again: what went wrong before that is over.
      const left = (record.errors ?? []).filter((error) => (page.wrong?.get(`${error.message}\n${error.where}`) ?? 0) > Date.now() - 3000);
      if (left.length !== (record.errors ?? []).length) change.errors = left;
    }
    os.records.change('windows', win.id, change);
    if (!page.shown) {
      page.shown = true;
      runs.get(win.program).shown = true;
      if (win.extra) d.windows.main(win.program)?.draw(); // its terminal needn't say "Starting" any more
      else page.slide = setTimeout(() => {
        if (win.page !== page || !os.records.get('windows', win.id)) return;
        if (!d.stays.delete(win.id)) os.records.change('windows', win.id, { side: 'page' });
        d.bringUp(win.id, win.program);
        d.cameBack(win.program);
      }, 250);
    }
    win.draw();
    d.titles();
    d.offerKeep(win.program);
  }

  /**
   * A page goes to another port of its program: one thing going on, so it stays in its window. The new page may have had
   * one of its own until now, if this comes long after somebody pressed something. That one closes, unless it was used.
   */
  function takeOver(win, port) {
    const other = winWith(win.program, port);
    if (other === win) return true;
    if (other?.page.clicked) return false;
    const waited = settle(win.page); // then the window has been brought up already
    Object.assign(win.page, { port, address: runs.get(win.program).ports.get(port) });
    came(win); // it has got there
    if (win.extra) os.records.change('windows', win.id, { shows: { program: win.program, port } });
    if (other?.extra) d.windows.shut(other.id);
    if (!waited) d.bringUp(win.id, win.program);
    else if (isTerminal(os.records.get('programs', win.program))) d.cameBack(win.program);
    return true;
  }
  /** It has gone there by itself. */
  function wentTo(win, address) {
    const port = [...runs.get(win.program)?.ports ?? []].find(([, one]) => new URL(one).origin === address)?.[0];
    if (win.page && port && port !== win.page.port) takeOver(win, port);
  }
  /** It wants to go to an address on `localhost`, where the browser would find nobody. */
  function leads(win, port, path) {
    if (!win.page || !port) return;
    if (!isOpen(win.program, port) || !takeOver(win, port)) return void asked(`http://localhost:${port}${path || '/'}`).catch(console.error);
    // A bare address doesn't take the place of the one that the port's page was opened with.
    if (path && path !== '/') runs.get(win.program).kept.set(port, path);
    if (win.page.expected && win.page.url === addressOf(win.program, win.page)) return; // it is on its way there
    load(win, true);
  }

  /** Something came from inside a page. */
  function heard(news) {
    const { window: id, kind, title, address, port, path, delta, x, y } = news;
    const win = d.windows.map.get(id);
    if (!win) return;
    if (kind === 'loaded') {
      const home = Boolean(win.page && address) && new URL(win.page.address).origin === address;
      wentTo(win, address);
      // A new title says nothing about where the page is going.
      if (win.page?.coming && address && !news.retitled) says(win, home);
      loaded(win, title ?? '', home);
    }
    else if (kind === 'clicked') {
      if (win.page) win.page.clicked = Date.now();
      d.popups.closeAll({ keepFocus: true });
      if (d.front() !== id) d.act('arrange', { window: id, front: true });
    } else if (kind === 'pressed') {
      // Also by the keyboard or an AI, so it says nothing about which window is wanted: only what may lead to a new page.
      if (win.page) win.page.clicked = Date.now();
    } else if (kind === 'download') d.handing.heard(news);
    else if (kind === 'leads') leads(win, port, path);
    else if (kind === 'find') d.list.open({ find: true });
    else if (kind === 'zoom' && win.page) {
      const box = win.page.frame.getBoundingClientRect();
      const scale = box.width / (win.page.frame.offsetWidth || 1);
      d.view.zoom(d.view.seen().zoom * Math.exp(-delta / 300), box.left + (x ?? 0) * scale, box.top + (y ?? 0) * scale);
    }
  }

  function wrong({ port, kind, message, where }) {
    const record = os.records.all('programs').find((one) => ALIVE.has(one.state) && (one.pages ?? []).some((page) => page.port === port));
    if (!record) return;
    const text = hide(String(message ?? '').trim() || 'An error without a message').slice(0, 2000);
    const place = where ? hide(String(where)) : '';
    const win = winWith(record.id, port);
    if (win) {
      const now = os.records.get('windows', win.id);
      if (!now) return;
      const all = (now.errors ?? []).map((one) => ({ ...one }));
      const index = all.findIndex((one) => one.message === text && one.where === place);
      const same = index >= 0 ? all.splice(index, 1)[0] : { message: text, where: place, times: 0 };
      same.times++;
      all.unshift(same);
      (win.page.wrong ??= new Map()).set(`${text}\n${place}`, Date.now());
      os.records.change('windows', win.id, { errors: all.slice(0, 20) });
    }
    const said = kind === 'promise' ? 'A promise failed in' : kind === 'logged' ? 'Logged as an error in' : 'An error in';
    os.records.log({ type: 'page', text: `${said} ${d.nameOf(record.id)}: ${text.split('\n')[0].slice(0, 300)}${place ? ` (${place})` : ''}`, app: record.app, program: record.id });
  }
  const hide = (text) => os.permissions.hide(text);

  const portOf = (address) => {
    let url;
    try { url = new URL(address); } catch { return null; }
    if (LOCAL.test(url.hostname)) return { url, port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80) };
    for (const run of runs.values()) for (const [port, at] of run.ports) if (new URL(at).origin === url.origin) return { url, port };
    return { url, port: null };
  };
  const serving = (port) => {
    const id = [...runs].find(([, run]) => run.ports.has(port))?.[0];
    return id && signIns.get(id) !== port ? id : undefined;
  };
  const isUp = (port) => { const program = serving(port); return program && (winWith(program, port) ?? awaiting(program, port)); };

  /** Shows the page on a port, at the path of a link, and brings its window to the front. */
  function go(port, url, person) {
    const program = serving(port);
    if (!program) return null;
    let win = winWith(program, port) ?? awaiting(program, port); // a page on its way there gets no second window
    const path = url ? url.pathname + url.search + url.hash : '/';
    const { kept } = runs.get(program);
    const news = path !== '/' && path !== kept.get(port);
    if (news) kept.set(port, path);
    if (!win) {
      const main = d.windows.main(program);
      if (main && !main.page && !isTerminal(os.records.get('programs', program))) { show(main, port); win = main; } else win = d.windows.map.get(d.openExtra(program, port));
    } else if (news && win.page.port === port) load(win, true);
    if (!win) return null;
    if (person) {
      if (!win.extra && os.records.get('windows', win.id).loaded) os.records.change('windows', win.id, { side: 'page' });
      d.goTo(win.id);
    } else d.bringUp(win.id, program);
    return win.id;
  }

  function outside(url) {
    if (!/^(https?|mailto):$/.test(url.protocol)) return d.notices.notice({ text: `A program asked to open ${url.protocol.replace(':', '')}, which can’t be opened here.`, bad: true });
    const tab = window.open(url.href, '_blank');
    if (tab) { try { tab.opener = null; } catch { /* it is on another site already */ } return; }
    d.notices.notice({ text: `A program wants to open ${url.host || url.href} in a new tab.`, button: 'Open it', press: () => window.open(url.href, '_blank', 'noopener') });
  }

  /** A link that a program asked to be opened, as with xdg-open. Its page may take a moment to come. */
  async function asked(address) {
    if (os.programs.isSignIn(address)) return; // Programs says so through onSignIn, and a strip shows it
    const { url, port } = portOf(address) ?? {};
    if (!url) return;
    if (port === null) return outside(url);
    if (!isUp(port)) {
      const path = url.pathname + url.search + url.hash;
      const there = serving(port);
      if (path !== '/') { if (there) runs.get(there).kept.set(port, path); else paths.set(port, path); }
      const came = await new Promise((done) => {
        const one = { port, done };
        waiting.add(one);
        setTimeout(() => { if (waiting.delete(one)) done(false); }, 30000);
      });
      if (!came) { paths.delete(port); if (!serving(port)) d.notices.notice({ text: `A program asked to open port ${port}, but nothing is served on it.`, bad: true }); }
      return;
    }
    go(port, url, false);
  }

  return {
    follow, heard, wrong, asked, go, serving, show, leave, askToLeave,
    forget(program) { runs.delete(program); signIns.delete(program); },
    run: (program) => runs.get(program),
    shows: (program) => [...d.windows.map.values()].some((win) => win.program === program && win.page),
    ports: () => [...runs].flatMap(([program, run]) => [...run.ports.keys()].filter((port) => signIns.get(program) !== port).map((port) => ({ program, port }))),
    address: (program, port) => runs.get(program)?.ports.get(port),
    /** A link that somebody pressed in a terminal. */
    openLink(address) {
      const { url, port } = portOf(address) ?? {};
      if (!url) return;
      if (port === null) { window.open(url.href, '_blank', 'noopener'); return; }
      if (!go(port, url, true)) d.notices.notice({ text: `Nothing is served on port ${port} now.`, bad: true });
    },
    signIn(program, signIn) {
      if (!signIn) { signIns.delete(program); return; }
      signIns.set(program, signIn.port);
      const waited = awaiting(program, signIn.port);
      if (waited) forgo(waited, signIn.port);
      const win = winWith(program, signIn.port);
      if (win?.extra) d.windows.shut(win.id); else if (win) leave(win);
    },
    reload(id) {
      const win = d.windows.map.get(id);
      if (!win) throw errorOf('not_found', `There is no window ${id}.`);
      if (!win.page) throw errorOf('not_ready', 'This window has no page to load again.');
      fresh(win);
      win.draw();
    },
  };
}
