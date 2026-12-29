// Small helpers for making elements.

/** h('button.a.b', { onclick, title, data: {…} }, ...children) */
export function h(what, props, ...children) {
  const [tag, ...classes] = what.split('.');
  const element = document.createElement(tag || 'div');
  if (tag === 'button') element.type = 'button';
  if (classes.length) element.className = classes.join(' ');
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null) continue;
    if (name === 'data') Object.assign(element.dataset, value);
    else if (name === 'style') Object.assign(element.style, value);
    else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'svg') element.innerHTML = value;
    else if (name in element && !name.startsWith('aria')) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

/** Changes a text only when it is another one, so that nothing is drawn without need. */
export function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

export const errorOf = (code, message) => Object.assign(new Error(message), { code });

/** Calls every listener, and gives what ends one. */
export function listeners() {
  const all = new Set();
  return {
    add(fn) { all.add(fn); return () => all.delete(fn); },
    tell(...what) { for (const fn of [...all]) fn(...what); },
  };
}

/** Splits words as a shell would: spaces part them, quotes keep them together. */
export function words(text) {
  const found = [];
  let word = null, quote = '';
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (quote) {
      if (letter === quote) quote = '';
      else if (letter === '\\' && quote === '"' && /["\\]/.test(text[i + 1] ?? '')) word += text[++i];
      else word += letter;
    } else if (letter === '"' || letter === "'") { quote = letter; word ??= ''; }
    else if (letter === '\\' && i + 1 < text.length) word = (word ?? '') + text[++i];
    else if (/\s/.test(letter)) { if (word !== null) found.push(word); word = null; }
    else word = (word ?? '') + letter;
  }
  if (word !== null) found.push(word);
  return found;
}

/** A name that is taken already gets a number: "Terminal", "Terminal 2". */
export function numbered(names) {
  const seen = new Map();
  return names.map((name) => { const at = (seen.get(name) ?? 0) + 1; seen.set(name, at); return at > 1 ? `${name} ${at}` : name; });
}
export function label(element, name) {
  if (element.getAttribute('aria-label') !== name) element.setAttribute('aria-label', name);
}

/** The words on the button that starts an ended program again. Page: things/records.md. */
export const againWords = (program) => (program?.not_fetched ? 'Try again' : 'Start again');

/** A question's buttons are named with this much of it. Page: controls/arriving.md. */
export const firstSentence = (text) => /^[\s\S]*?[.?!](?=\s|$)/.exec(text)?.[0] ?? text;
