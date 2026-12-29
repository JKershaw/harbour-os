// Built from canon/packs/plain-javascript.md: making parts of a page without a framework.

/**
 * @param {string} tag with classes, as in `div.apps-row`
 * @param {object} [props] `on…` are listeners, `data` and `style` are taken apart, and everything else is set as an attribute
 * @param {...(Node | string | null | false | undefined | any[])} children
 */
export function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const element = document.createElement(name);
  if (classes.length) element.className = classes.join(' ');
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'value') element.value = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat(9).filter((child) => child !== null && child !== undefined && child !== false && child !== ''));
  return element;
}

/** A picture from SVG text. As a picture it can run nothing, whoever drew it. */
export const picture = (svg) => h('img', { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt: '', draggable: 'false' });

/**
 * A part of a page that is drawn again only when what it shows is different, so that nobody loses what they were typing in it.
 * @param {HTMLElement} place
 */
export function part(place) {
  let last;
  return (facts, make) => {
    const now = JSON.stringify(facts);
    if (now === last) return;
    last = now;
    place.replaceChildren(...[make()].flat(9).filter(Boolean));
  };
}

/** 38 MB, 1.2 GB. */
export function bytes(number) {
  if (number < 1000) return `${number} bytes`;
  const units = ['KB', 'MB', 'GB'];
  let value = number / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < 2) { value /= 1000; unit += 1; }
  return `${value < 10 ? value.toFixed(1).replace('.0', '') : Math.round(value)} ${units[unit]}`;
}

/** 1.2 million. */
export function many(number) {
  if (number >= 999_500) return `${(number / 1e6).toFixed(number < 9.95e6 ? 1 : 0).replace('.0', '')} million`;
  return number.toLocaleString('en');
}

/** A key as the desktop shows it: its first four characters, some dots and its last four. */
export const masked = (key) => (key.length >= 16 ? `${key.slice(0, 4)}••••••${key.slice(-4)}` : '••••••••');

/** Text in which `words between these` are shown as code. */
export const rich = (text) => text.split(/(`[^`]+`)/).filter(Boolean).map((piece) => (piece.startsWith('`') ? h('code', {}, piece.slice(1, -1)) : piece));

/**
 * Those notes of an entry on our list that hold now. Until the server has said where its relay goes, nothing is said
 * about it.
 * @param {(string | { text: string, relay?: string, noRelay?: string })[]} notes
 * @param {string[] | null} hosts
 */
export const said = (notes, hosts) => notes.map((one) => (typeof one === 'string' ? { text: one } : one))
  .filter((note) => (!note.relay || hosts?.includes(note.relay)) && (!note.noRelay || (hosts && !hosts.includes(note.noRelay))));
