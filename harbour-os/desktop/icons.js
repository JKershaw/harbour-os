// Thin line icons, and pictures for apps. Page: desktop/dock.md.
import { h } from './dom.js';

const line = (body, size = 16) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const icons = {
  reload: line('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.7h-2.7"/>'),
  terminal: line('<path d="m4 5 3 3-3 3M8.5 11.5H12"/>'),
  page: line('<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 6h11"/>'),
  minimise: line('<path d="M4 8.5h8"/>'),
  maximise: line('<rect x="3.5" y="3.5" width="9" height="9" rx="1.2"/>'),
  normal: line('<rect x="3" y="5.5" width="7.5" height="7.5" rx="1.2"/><path d="M6 3.2h5.6a1.2 1.2 0 0 1 1.2 1.2V10"/>'),
  dots: line('<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/>'),
  home: line('<path d="M2.5 7.5 8 3l5.5 4.5M4 6.8V13h8V6.8"/>', 20),
  open: line('<rect x="2.5" y="5" width="8.5" height="8" rx="1.5"/><path d="M5.5 3h6.5a1.5 1.5 0 0 1 1.5 1.5v6"/>', 20),
  close: line('<path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6"/>'),
  plus: line('<path d="M8 3v10M3 8h10"/>', 20),
  more: line('<path d="M8 3.5v9M3.5 8h9"/>'),
  less: line('<path d="M3.5 8h9"/>'),
  all: line('<path d="M2.8 6V2.8H6M10 2.8h3.2V6M13.2 10v3.2H10M6 13.2H2.8V10"/>'),
  tidy: line('<rect x="2.5" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="2.5" width="4.6" height="4.6" rx="1"/><rect x="2.5" y="8.9" width="4.6" height="4.6" rx="1"/><rect x="8.9" y="8.9" width="4.6" height="4.6" rx="1"/>'),
  search: line('<circle cx="7" cy="7" r="4"/><path d="m10 10 3.2 3.2"/>'),
  file: line('<path d="M4 2.5h5L12 5.6v7.9H4zM9 2.5v3.1h3"/>'),
  command: line('<path d="m4 5 3 3-3 3"/>'),
  activity: line('<path d="M2 8.5h2.7L6.4 4l3 8 1.7-3.5H14"/>', 24),
  window: line('<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 6h11"/>'),
};

const HUES = [174, 212, 262, 330, 14, 38, 142, 190, 236, 292, 350, 62];
const hash = (text) => { let sum = 7; for (const letter of text) sum = (sum * 31 + letter.codePointAt(0)) >>> 0; return sum; };

/** Which letters and colour each app without an icon gets, so that no two look alike. In the order of the apps. */
export function made(apps) {
  const taken = new Set(), result = new Map();
  for (const app of apps) {
    const name = String(app.name || app.id);
    const parts = name.split(/[\s_.\-/@]+/).filter(Boolean);
    const letters = (parts.length > 1 ? [...parts[0]][0] + [...parts[1]][0] : [...(parts[0] ?? '?')].slice(0, 2).join('')).toUpperCase();
    let hue = hash(app.id) % HUES.length, shape = 0;
    while (taken.has(`${letters} ${hue} ${shape}`)) { hue = (hue + 5) % HUES.length; if (hue === hash(app.id) % HUES.length) shape++; }
    taken.add(`${letters} ${hue} ${shape}`);
    result.set(app.id, { letters, hue: HUES[hue], shape });
  }
  return result;
}

const escape = (text) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
const drawn = ({ letters, hue, shape }) => `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="hsl(${hue} 45% 42%)"/>${shape ? `<circle cx="${6 + (shape % 4) * 9}" cy="34" r="2.5" fill="#fff"/>` : ''}<text x="20" y="26" text-anchor="middle" font-size="16" font-weight="600" font-family="system-ui, sans-serif" fill="#fff">${escape(letters)}</text></svg>`;
const TERMINAL = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#1a1d27"/><rect x=".5" y=".5" width="39" height="39" rx="9.5" fill="none" stroke="#fff" stroke-opacity=".12"/><path d="m11 14 6.5 6-6.5 6M20.5 27H29" fill="none" stroke="#2dd4bf" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', avif: 'image/avif' };

/** `icon(id)` gives an element with an app's picture, and `screen(svg)` one for a screen. */
export function createIcons(os) {
  const loaded = new Map(); // path and version, to a promise of an address
  const picture = (app) => {
    const key = `${app.icon} ${app.version}`;
    if (!loaded.has(key)) loaded.set(key, (async () => {
      const bytes = await os.runtime.files.read(app.icon);
      if (!bytes?.length) throw new Error('empty');
      const type = TYPES[app.icon.split('.').pop().toLowerCase()];
      return URL.createObjectURL(new Blob([bytes], type ? { type } : {}));
    })().catch(() => { loaded.delete(key); return null; }));
    return loaded.get(key);
  };
  return {
    icon(id) {
      const element = h('span.desktop-icon');
      const apps = os.records.all('apps');
      const app = apps.find((one) => one.id === id);
      if (app?.icon) {
        picture(app).then((address) => {
          if (address) element.replaceChildren(h('img', { src: address, alt: '', draggable: false }));
          else plain();
        });
      } else plain();
      function plain() {
        element.innerHTML = id === 'terminal' ? TERMINAL : drawn(made(apps.filter((one) => one.id !== 'terminal')).get(id) ?? made([{ id, name: id }]).get(id));
      }
      return element;
    },
    screen(svg) { return h('span.desktop-icon.desktop-icon-screen', { svg: svg || icons.window }); },
  };
}
