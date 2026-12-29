// Built from canon/harbour-os/permissions.md: the Assistant's chat and its form are for the person alone,
// so everything here that can be pressed or filled in says `data-person`.

const PERSON = ['a', 'button', 'input', 'textarea', 'select', 'summary', 'details', 'label', 'form'];

/** A new element. Props that start with `on` are listeners, `text` is its text, others are attributes. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  if (PERSON.includes(tag)) node.setAttribute('data-person', '');
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

/**
 * The line that screen readers hear, which says what a press changed. `say(text)` fills it.
 * It has to be on the screen before the words come, and stay when the rest is drawn again.
 */
export function heard(host) {
  const node = el('p', { class: 'assistant-heard', role: 'status', 'data-person': true });
  host.append(node);
  return {
    // Emptied first, so that the same words are said again.
    say(text) { node.textContent = ''; setTimeout(() => { node.textContent = text; }, 50); },
    end: () => node.remove(),
  };
}
