// Built from canon/harbour-os/files.md ("One tab at a time"). A card over everything, for when this tab
// can't have its workspace.

/** @param {{ title: string, text: string, buttons?: { text: string, press: () => void, main?: boolean }[], busy?: boolean }} about */
let waiting = null;
let changed = () => {};

/** What the card waits for: `{ why, choices }` with the words on its buttons, or `null` when nothing is for the person to decide. */
export const waitsFor = () => waiting;
/** Calls `fn` whenever that changes. */
export const onWaiting = (fn) => { changed = fn; };

function wait(next) {
  if (JSON.stringify(next) === JSON.stringify(waiting)) return;
  waiting = next;
  changed();
}

export function showCard(about) {
  let card = document.querySelector('.files-cover');
  if (!card) {
    card = document.createElement('div');
    card.className = 'files-cover';
    card.innerHTML = '<div class="files-card" role="alertdialog" aria-labelledby="files-card-title" aria-describedby="files-card-text"><h2 id="files-card-title"></h2><p id="files-card-text" aria-live="polite"></p><div class="files-card-buttons"></div></div>';
    document.body.append(card);
  }
  card.querySelector('h2').textContent = about.title;
  const p = card.querySelector('p');
  if (p.textContent !== about.text) p.textContent = about.text;
  card.firstElementChild.setAttribute('aria-busy', String(!!about.busy));
  const row = card.querySelector('.files-card-buttons');
  const labels = (about.buttons ?? []).map((one) => one.text).join('\n');
  if (row.dataset.labels !== labels) {
    row.dataset.labels = labels;
    row.replaceChildren(...(about.buttons ?? []).map((one) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = one.text;
      button.dataset.person = 'workspace';
      if (one.main) button.className = 'primary';
      button.addEventListener('click', () => one.press());
      return button;
    }));
    row.querySelector('.primary')?.focus({ preventScroll: true });
  }
  wait(about.busy || !about.buttons?.length ? null : { why: about.title, choices: about.buttons.map((one) => one.text) });
}

export function hideCard() {
  document.querySelector('.files-cover')?.remove();
  wait(null);
}
