// Built from canon/harbour-os/desktop/look.md: small drawings, made here, for our own apps and those on our list.

const tile = (from, to, drawing) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#g)"/><g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${drawing}</g></svg>`;

export const icons = {
  terminal: tile('#374151', '#1f2430', '<path d="M18 23l10 9-10 9"/><path d="M34 42h13"/>'),
  hello: tile('#2cb5a6', '#0d857a', '<path d="M15 20a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v17a4 4 0 0 1-4 4H32l-9 8v-8h-4a4 4 0 0 1-4-4z"/><path d="M25 26v1M39 26v1"/><path d="M25 33q7 5 14 0"/>'),
  claude: tile('#d58a63', '#b4623c', '<path d="M32 15v34M17.3 23.5l29.4 17M46.7 23.5l-29.4 17"/>'),
  pi: tile('#5a6474', '#343c49', '<path d="M17 23h30M25 23v24M39 23v17c0 5 2 7 6 7"/>'),
  kimi: tile('#5d6be0', '#3540a3', '<path d="M42 40a15 15 0 1 1-13-23 12 12 0 0 0 13 23z"/><path d="M45 17v8M41 21h8"/>'),
  harbour: tile('#3b82a6', '#1f5673', '<circle cx="32" cy="18" r="4.5"/><path d="M32 23v26M24 29h16M16 37c1 8 8 12 16 12s15-4 16-12"/>'),
  tiddlywiki: tile('#6f86d6', '#4457a6', '<path d="M22 15h22a3 3 0 0 1 3 3v28a3 3 0 0 1-3 3H22a4 4 0 0 1-4-4V19a4 4 0 0 1 4-4z"/><path d="M18 42a4 4 0 0 1 4-3h25M27 24h12M27 31h8"/>'),
  nodered: tile('#c25555', '#8f3030', '<rect x="12" y="17" width="16" height="11" rx="3"/><rect x="36" y="36" width="16" height="11" rx="3"/><path d="M28 22.5c12 0-4 19 8 19"/>'),
  marp: tile('#4aa3c7', '#24708f', '<rect x="13" y="16" width="38" height="25" rx="3"/><path d="M32 41v5M24 50l8-4 8 4M21 33v-8l5 5 5-5v8M40 25v8M36.5 30l3.5 3.5 3.5-3.5"/>'),
  json: tile('#8b76c9', '#5f4a9e', '<path d="M26 17c-7 0-6 4-6 8s-1 7-5 7c4 0 5 3 5 7s-1 8 6 8M38 17c7 0 6 4 6 8s1 7 5 7c-4 0-5 3-5 7s1 8-6 8"/><path d="M32 27v.1M32 37v.1"/>'),
  doom: tile('#9b3b2f', '#4a1c18', '<circle cx="32" cy="32" r="14"/><path d="M32 12v12M32 40v12M12 32h12M40 32h12"/>'),
  canon: tile('#5b8f7b', '#2f5f4e', '<circle cx="32" cy="32" r="17"/><circle cx="26" cy="29" r="6"/><circle cx="39" cy="37" r="4"/>'),
  http: tile('#d9a13f', '#a87417', '<path d="M14 21a3 3 0 0 1 3-3h10l5 5h15a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z"/><path d="M24 35h16M34 29l6 6-6 6"/>'),
};

/** The Store's own, for the dock. It takes the colour of the text around it. */
export const storeIcon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v8.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V10"/><path d="M4.8 4h14.4L21 9a2.5 2.5 0 0 1-4.5 1.5 2.9 2.9 0 0 1-4.5 0 2.9 2.9 0 0 1-4.5 0A2.5 2.5 0 0 1 3 9z"/><path d="M9.5 20v-4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V20"/></svg>';

const COLOURS = [['#2cb5a6', '#0d857a'], ['#6f86d6', '#4457a6'], ['#c77b52', '#96502b'], ['#8b76c9', '#5f4a9e'], ['#4aa3c7', '#24708f'], ['#b8608f', '#873c65'], ['#6b9c4f', '#467030'], ['#d9a13f', '#a87417']];

/** For an app without a picture: its first letters on a colour that its id decides. */
export function letterIcon(id, name) {
  let sum = 7;
  for (const c of id) sum = (sum * 31 + c.codePointAt(0)) % 100_003;
  const [from, to] = COLOURS[sum % COLOURS.length];
  const words = name.split(/\s+/).filter(Boolean);
  const letters = (words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...(words[0] ?? '?')].slice(0, 2).join('')).replace(/[<>&"]/g, '');
  return tile(from, to, `<text x="32" y="41" text-anchor="middle" font-family="system-ui,sans-serif" font-size="25" font-weight="600" fill="#fff" stroke="none">${letters}</text>`);
}
