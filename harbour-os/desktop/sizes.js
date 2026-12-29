// Larger and smaller: how large what is in a window is shown. Page: desktop/windows.md.
// It is kept for this device, in `harbour-os-3-desktop`: { text, sizes: { APP: { zoom, computer, nearer } } },
// with `text` in pixels for all terminals, and for each app `zoom` in percent and `computer` for a page, and `nearer` in percent for one that is shown as on a computer. What is as it started isn't there.
import { PAGE_STEPS, SMALLEST_TEXT, LARGEST_TEXT, COMPUTER, NEARER_STEPS, startText, pageStep, textStep, nearness, nearerStep } from './steps.js';

export const KEY = 'harbour-os-3-desktop';

export function createSizes(d) {
  const { os } = d;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
  let kept = read().sizes ?? {};
  let text = read().text; // of every terminal
  window.addEventListener('storage', (event) => { if (event.key === KEY || event.key === null) { ({ sizes: kept = {}, text } = read()); d.windows.drawAll(); } });

  const appOf = (win) => os.records.get('programs', win.program)?.app ?? 'terminal';
  const of = (win) => kept[appOf(win)] ?? {};
  const write = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), text, sizes: kept })); } catch { /* it lasts until the page is reloaded */ }
    d.windows.drawAll(); // every window that is concerned is shown that way
  };
  function setText(value) { text = value === startText(d.now) ? undefined : value; write(); }
  function keep(win, name, value) {
    const app = appOf(win);
    const one = { ...kept[app], [name]: value };
    if (value === undefined) delete one[name];
    kept = { ...kept, [app]: one };
    if (!Object.keys(one).length) delete kept[app];
    write();
  }

  const textOf = () => text ?? startText(d.now);
  const zoomOf = (win) => of(win).zoom ?? 100;
  const asComputer = (win) => d.compact && Boolean(of(win).computer);

  /** What there is to size in this window: the `page` in sight, the `text` of a terminal, or nothing. */
  function kind(win) {
    if (!win?.program) return null;
    const record = os.records.get('windows', win.id);
    if (win.page && (win.extra || record?.side === 'page')) return 'page';
    return win.term ? 'text' : null;
  }

  /** The frame is laid out in the room that it has at this size, and drawn as large as the window. */
  function layPage(win) {
    const { page } = win;
    const computer = asComputer(win);
    let css = { width: '', height: '', transform: '' };
    let room = { width: '', height: '' }; // what can be moved over: as large as the page is drawn, and no more
    if (computer) {
      const { clientWidth: width, clientHeight: height } = win.paper;
      const fits = width / COMPUTER;
      if (!fits) return; // nobody sees it, and its size isn't known
      // Closer, it is only drawn larger. Then it is larger than its window, which can be moved over it with a finger.
      const scale = Math.max(fits, (of(win).nearer ?? 0) / 100);
      css = { width: `${COMPUTER}px`, height: `${height / fits}px`, transform: `scale(${scale})` };
      room = { width: `${Math.floor(COMPUTER * scale)}px`, height: `${Math.floor(height / fits * scale)}px` };
    } else if (zoomOf(win) !== 100) {
      const scale = zoomOf(win) / 100;
      css = { width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})` };
    }
    win.paper.classList.toggle('nearer', computer && nearness(win.paper.clientWidth) < (of(win).nearer ?? 0));
    for (const [element, styles] of [[page.frame, css], [page.room, room]]) for (const [name, value] of Object.entries(styles)) if (element.style[name] !== value) element.style[name] = value;
  }

  function apply(win) {
    if (win.term) win.term.show(textOf(win));
    if (!win.page) return;
    if (!win.watched) {
      win.watched = new ResizeObserver(() => { if (win.page) layPage(win); });
      win.watched.observe(win.paper);
    }
    layPage(win);
  }

  /** The three things to press, and the fourth for a page on a phone or a tablet. Null where there is nothing to size. */
  function controls(win) {
    const what = kind(win);
    if (!what) return null;
    const isText = what === 'text';
    const computer = !isText && asComputer(win);
    if (computer) {
      const { clientWidth: width } = win.paper, near = nearness(width, of(win).nearer);
      const go = (way) => () => keep(win, 'nearer', nearerStep(width, near, way));
      return {
        smaller: { text: 'Smaller', off: near <= nearness(width), press: go(-1) },
        figure: { text: `${Math.round(near)}%`, off: near <= nearness(width), press: () => keep(win, 'nearer', undefined) },
        larger: { text: 'Larger', off: near >= NEARER_STEPS.at(-1), press: go(1) },
        computer: { text: 'As on a computer', on: true, press: () => { keep(win, 'nearer', undefined); keep(win, 'computer', undefined); } },
      };
    }
    const now = isText ? textOf() : zoomOf(win);
    const change = (way) => () => {
      if (isText) return setText(textStep(textOf(), way));
      const next = pageStep(zoomOf(win), way);
      keep(win, 'zoom', next === 100 ? undefined : next);
    };
    return {
      smaller: { text: 'Smaller', off: now <= (isText ? SMALLEST_TEXT : PAGE_STEPS[0]), press: change(-1) },
      figure: { text: isText ? `${now}px` : `${now}%`, press: () => (isText ? setText(startText(d.now)) : keep(win, 'zoom', undefined)) },
      larger: { text: 'Larger', off: now >= (isText ? LARGEST_TEXT : PAGE_STEPS.at(-1)), press: change(1) },
      computer: !isText && d.compact ? { text: 'As on a computer', on: false, press: () => keep(win, 'computer', true) } : null,
    };
  }

  return {
    apply, controls, textOf,
    /** Somebody has sized the text with the wheel or with two fingers. */
    keepText(win, size) { setText(size); },
  };
}
