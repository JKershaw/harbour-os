// Built from canon/harbour-os/starting.md: the one line that says what is happening, and the card for a start that
// failed. Both are styled in `page/page.css`, which is part of the page itself.

/** Shows the sentence, or takes the line away when there is none. */
export function showLine(page, sentence) {
  let line = page.querySelector('.starting-line');
  if (!sentence || page.querySelector('.starting-card')) {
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
  line.querySelector('span').textContent = sentence;
}

/** @param {{ title: string, what: string[] }} failure */
export function showFailure(page, { title, what }) {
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
  page.body.append(card);
}
