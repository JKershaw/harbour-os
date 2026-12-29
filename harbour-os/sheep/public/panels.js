// The menu, the best days, and what is shown when a round ends. Built from canon/harbour-os/apps/sheep.md.
import { cleanLetters, showTime } from './game/best.js';
import { dogById, dogs } from './game/dogs.js';
import { fields, openFields, sheepIn } from './game/fields.js';
import { drawDog } from './view/animals.js';

/** Makes an element. Text is always put in as text, never as HTML. */
function el(kind, given = {}, ...children) {
  const { on = {}, data = {}, ...rest } = given;
  const made = document.createElement(kind);
  for (const [name, value] of Object.entries(rest)) {
    if (value === false || value == null) continue;
    if (name === 'class') made.className = value;
    else made.setAttribute(name, value);
  }
  Object.assign(made.dataset, data);
  for (const [name, fn] of Object.entries(on)) made.addEventListener(name, fn);
  made.append(...children.filter((one) => one != null));
  return made;
}

/** A dog that stands still, for a button. */
export function paintDog(canvas, id, width, height, size) {
  const sharp = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = width * sharp;
  canvas.height = height * sharp;
  const c = canvas.getContext('2d');
  c.scale(sharp, sharp);
  c.translate(width / 2 - size * 0.6, height - 4);
  c.scale(size, size);
  c.fillStyle = 'rgba(128, 140, 135, 0.3)';
  c.beginPath();
  c.ellipse(0.5, 0.1, 7.5, 1.3, 0, 0, 7);
  c.fill();
  drawDog(c, id, { stride: 0, speed: 0, lies: false, time: 0 });
}

const dogName = (id) => dogById(id).name;

function bestTable(list, fresh = 0) {
  return el('table', {}, el('tbody', {}, ...list.map((day, i) => el('tr', { class: i + 1 === fresh ? 'new' : null },
    el('td', {}, String(i + 1)),
    el('td', { class: 'letters' }, day.letters),
    el('td', { class: 'small' }, dogName(day.dog)),
    el('td', { title: day.on || null }, showTime(day.seconds))))));
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ state: () => object, onDog: Function, onMode: Function, onField: Function, onAgain: Function }} given
 */
export function createMenu(dialog, { state, onDog, onMode, onField, onAgain }) {
  let page = 'play';

  function show(which = page) {
    page = which;
    const now = state();
    const tab = (id, name) => el('button', { 'aria-pressed': String(page === id), on: { click: () => { show(id); dialog.scrollTop = 0; } }, data: { focus: `tab ${id}` } }, name);
    const focused = document.activeElement?.dataset?.focus;
    const scrolled = dialog.scrollTop;
    dialog.replaceChildren(
      el('div', { class: 'top' },
        el('div', { class: 'tabs' }, tab('play', 'Play'), tab('best', 'Best days')),
        el('button', { class: 'plain', on: { click: () => dialog.close() } }, now.begun ? 'Carry on' : 'Close')),
      el('div', { class: 'inside' }, ...(page === 'play' ? playPage(now) : bestPage(now))));
    dialog.querySelectorAll('canvas').forEach((canvas) => paintDog(canvas, canvas.dataset.dog, 64, 42, 3.4));
    if (!dialog.open) {
      dialog.showModal();
      dialog.scrollTop = 0;
    } else {
      dialog.scrollTop = scrolled;
      if (focused) dialog.querySelector(`[data-focus="${focused}"]`)?.focus();
    }
  }

  function modeCards(now) {
    const card = (id, name, about) => el('button', { class: 'card', 'aria-pressed': String(now.mode === id), data: { focus: `mode ${id}` }, on: { click: () => { if (now.mode !== id) onMode(id); show(); } } }, el('b', {}, name), el('small', {}, about));
    return el('div', { class: 'row' }, card('whistle', 'Whistle', 'You stand, the dog runs'), card('lead', 'Lead the dog', 'Mouse, finger or arrows'));
  }

  function playPage(now) {
    const first = (id) => now.best[now.mode][id]?.[0];
    const place = (field) => el('button', { class: `place${field.id === now.field.id ? ' here' : ''}`, 'aria-current': field.id === now.field.id ? 'true' : null, on: { click: () => { dialog.close(); onField(field); } } },
      el('span', {}, el('b', {}, field.name), el('small', {}, `${sheepIn(field)} sheep. ${field.about}`)),
      el('span', { class: 'time' }, first(field.id) ? showTime(first(field.id).seconds) : ''));
    return [
      el('section', {}, el('h2', {}, 'Dog'),
        el('div', { class: 'row' }, ...dogs.map((dog) => el('button', { class: 'card', 'aria-pressed': String(dog.id === now.dog), data: { focus: `dog ${dog.id}` }, on: { click: () => { onDog(dog.id); show(); } } },
          el('canvas', { 'aria-hidden': 'true', data: { dog: dog.id } }), el('b', {}, dog.name), el('small', {}, dog.about))))),
      el('section', {}, el('h2', {}, 'You'), modeCards(now),
        now.begun ? el('p', { class: 'small', style: 'margin-top: 6px' }, 'Changing this starts the round again.') : null),
      el('section', {}, el('h2', {}, 'Fields'),
        el('div', { class: 'places' }, ...fields.slice(0, now.reached).map(place)),
        now.reached < fields.length ? el('p', { class: 'small', style: 'margin-top: 6px' }, 'Bring everyone home on the last one to reach the next.') : null),
      el('section', {}, el('h2', {}, 'Open field, where it never gets dark'),
        el('div', { class: 'row' }, ...openFields.map((field) => el('button', { class: 'card', 'aria-pressed': String(field.id === now.field.id), 'aria-label': field.name, on: { click: () => { dialog.close(); onField(field); } } },
          el('b', {}, String(sheepIn(field))), el('small', {}, first(field.id) ? showTime(first(field.id).seconds) : 'sheep'))))),
      now.begun ? el('div', { class: 'buttons' }, el('button', { class: 'plain', on: { click: () => { dialog.close(); onAgain(); } } }, 'Start this round again (R)')) : null,
    ].filter(Boolean);
  }

  function bestPage(now) {
    const lists = [...fields, ...openFields].filter((field) => now.best[now.mode][field.id]?.length);
    const word = now.mode === 'whistle' ? 'whistling' : 'leading the dog';
    return [
      el('p', { class: 'small' }, `The five fastest times on each field, ${word}.`),
      ...lists.map((field) => el('section', {}, el('h2', {}, field.name), bestTable(now.best[now.mode][field.id]))),
      lists.length ? null : el('p', {}, 'None yet. The first time you bring everyone home goes here.'),
    ].filter(Boolean);
  }

  // A press beside the panel closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  return { show: () => show('play') };
}

/**
 * What is shown when a round ends.
 * @param {HTMLDialogElement} dialog
 */
export function createEnd(dialog, { onAgain, onNext, onMenu, onKeep }) {
  // There is always something to choose here, so Escape leads to the menu.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave(onMenu);
  });
  let keep = async () => {};
  async function leave(then) {
    await keep();
    dialog.close();
    then();
  }
  const button = (name, then, main) => el('button', { class: main ? 'main' : 'plain', type: 'button', on: { click: () => leave(then) } }, name);

  return {
    /** The same as pressing Again: a day with its letters is kept first. */
    again: () => leave(onAgain),

    dark({ home, all }) {
      keep = async () => {};
      const left = all - home;
      dialog.replaceChildren(el('div', { class: 'inside' },
        el('div', {}, el('h2', { id: 'end-title' }, 'It got dark'),
          el('p', {}, `${home ? `${home} of ${all} ${home === 1 ? 'is' : 'are'} home. ` : ''}${home ? (left === 1 ? 'The other one sleeps' : 'The others sleep') : 'The sheep sleep'} where ${left === 1 ? 'it is' : 'they are'}, and quite well.`)),
        el('div', { class: 'buttons' }, button('Menu', onMenu), button('Try again tomorrow', onAgain, true))));
      dialog.showModal();
      dialog.querySelector('.main').focus();
    },

    /** @param {{ seconds: number, place: number, letters: string, next: object|null, last: boolean, fresh: boolean, list: object[] }} day */
    won(day) {
      const title = day.last ? 'That was the last field' : 'Everyone is home';
      const places = ['', 'Your fastest day here', 'Second fastest day here', 'Third fastest day here', 'Fourth fastest day here', 'Fifth fastest day here'];
      const table = el('div', {}, day.place || !day.list.length ? '' : bestTable(day.list));
      const input = el('input', { value: day.letters, 'aria-label': 'Three letters', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'ABC' });
      const save = el('button', { class: 'plain', type: 'submit' }, 'Keep');
      const about = el('p', { class: 'small' }, 'Three letters for the best days');
      const form = el('form', { on: { submit: (event) => { event.preventDefault(); keep(true); } } }, about, el('div', { class: 'initials', style: 'margin-top: 6px' }, input, save));
      const ready = () => { save.disabled = !cleanLetters(input.value); save.style.opacity = save.disabled ? 0.45 : 1; };
      input.addEventListener('input', (event) => {
        if (!event.isComposing) input.value = [...input.value.normalize('NFC').toLocaleUpperCase('en')].filter((one) => /\p{L}/u.test(one)).slice(0, 3).join('');
        ready();
      });
      ready();

      let done = !day.place;
      keep = async (stay) => {
        const letters = cleanLetters(input.value);
        if (done || !letters) return;
        done = true;
        const { list, place } = await onKeep(letters);
        if (!stay) return;
        form.replaceWith(bestTable(list, place));
        dialog.querySelector('.main').focus();
      };

      dialog.replaceChildren(el('div', { class: 'inside' },
        el('div', {}, el('h2', { id: 'end-title' }, title),
          el('p', { class: 'big-time' }, showTime(day.seconds)),
          day.place ? el('p', {}, places[day.place]) : null),
        day.place ? form : table,
        day.last ? el('p', { class: 'small' }, 'There is still the open field, where it never gets dark.') : null,
        day.fresh && day.next ? el('p', { class: 'small' }, `Next: ${day.next.name}. ${day.next.about}.`) : null,
        el('div', { class: 'buttons' }, button('Menu', onMenu), button('Again', onAgain, !day.next), day.next ? button('Next field', onNext, true) : null)));
      dialog.showModal();
      // On a phone the keyboard stays away until the person touches the box.
      const typing = day.place && !matchMedia('(pointer: coarse)').matches;
      (typing ? input : dialog.querySelector('.main')).focus();
      if (typing) input.select();
    },
  };
}
