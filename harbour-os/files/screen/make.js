// Built from canon/packs/plain-javascript.md. Makes an element.

/** @returns {HTMLElement} */
export function make(tag, about = {}, ...inside) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(about)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'html') element.innerHTML = value;
    else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'class') element.className = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...inside.filter((one) => one !== null && one !== undefined));
  return element;
}

/** A button with an icon, with its words beside it when there is room. */
export const tool = (icon, words, press, more = {}) => make('button', { type: 'button', title: words, 'aria-label': words, onclick: press, ...more, class: `files-tool ${more.class ?? ''}`.trim() },
  make('span', { class: 'files-icon', html: icon }), make('span', { class: 'files-words' }, words));
