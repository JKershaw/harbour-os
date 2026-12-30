// Built from canon/harbour-os/starting.md: the one line that says what is happening, and the card for a start that
// failed. Both are styled in `page/page.css`, which is part of the page itself.
import { words } from './failure.js';

/**
 * Shows what is happening, or takes it away when there is nothing to say. While the desktop isn't shown it stands below
 * the ship, and afterwards, in a restart, at the top.
 * @param {{ sentence: string, second?: string, offer?: boolean } | null} now `second` is what it is waiting for, and
 *   `offer` whether there is a button that loads the page again.
 */
export function showLine(page, now) {
  let line = page.querySelector('.starting-line');
  if (!now || page.querySelector('.starting-card')) {
    if (line) line.hidden = true;
    return;
  }
  if (!line) {
    line = page.createElement('div');
    line.className = 'starting-line';
    line.setAttribute('role', 'status');
    line.append(page.createElement('i'), page.createElement('span'));
  }
  // Last in the body, over whatever has been put there since.
  if (!line.isConnected) page.body.append(line);
  line.hidden = false;
  line.querySelector('span').textContent = now.sentence;
  let second = line.querySelector('p');
  if (now.second && !second) line.append((second = page.createElement('p')));
  if (second && now.second) second.textContent = now.second;
  else second?.remove();
  let button = line.querySelector('button');
  if (now.offer && !button) {
    button = Object.assign(page.createElement('button'), { type: 'button', textContent: 'Load the page again' });
    button.addEventListener('click', () => location.reload());
    line.append(button);
  } else if (!now.offer) button?.remove();
}

/**
 * @param {{ title: string, what: string[] }} failure
 * @param {null | (() => Promise<any>)} [copy] hands the person their work: there is then a button for it
 */
export function showFailure(page, { title, what }, copy = null) {
  if (page.querySelector('.starting-card')) return;
  showLine(page, null);
  const card = page.createElement('div');
  card.className = 'starting-card';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-labelledby', 'starting-title');
  const heading = page.createElement('h1');
  heading.id = 'starting-title';
  heading.textContent = title;
  const button = page.createElement('button');
  button.type = 'button';
  button.className = 'primary';
  button.textContent = 'Reload the page';
  button.addEventListener('click', () => location.reload());
  card.append(heading, ...what.map((text) => Object.assign(page.createElement('p'), { textContent: text })), button);
  if (copy) {
    const take = Object.assign(page.createElement('button'), { type: 'button', textContent: 'Take a copy' });
    const said = page.createElement('p');
    said.setAttribute('role', 'status');
    take.addEventListener('click', async () => {
      take.disabled = true;
      said.textContent = 'Putting it together…';
      try {
        const made = await copy();
        said.textContent = made?.name ? `Handed to you as ${made.name}.` : 'The copy was handed to you.';
      } catch (error) {
        console.error(error);
        said.textContent = `The copy couldn’t be made. ${words(error)}`.trim();
      }
      take.disabled = false;
    });
    card.append(take, said);
  }
  page.body.append(card);
}
