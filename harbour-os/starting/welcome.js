// Built from canon/harbour-os/starting.md: the one window of a first visit.
import anchor from './anchor.svg';

const TERMINAL = ['Open a terminal', { app: 'terminal' }];
// Nobody can type much with a finger, so there the terminal comes last.
const BUTTONS = [
  ['Play a game', { app: 'sheep' }],
  ['Write a note', { app: 'notes' }],
  ['Try an example with a page', { app: 'hello' }],
  ['Open the store', { screen: 'store' }],
];
const FINGER = '(max-width: 599.98px), (max-height: 449.98px), (pointer: coarse)';

function element(tag, props, ...children) {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...children);
  return made;
}

/** The line that screen readers hear. It isn't in the window, because the window goes when another one opens. */
function makeHeard() {
  const line = element('div', { className: 'starting-heard' });
  line.setAttribute('role', 'status');
  document.body.append(line);
  return (sentence) => {
    // Emptied first, so that the same sentence is heard again.
    line.textContent = '';
    setTimeout(() => { line.textContent = sentence; }, 50);
  };
}

function draw(os, into, heard) {
  const said = element('p', { className: 'starting-said' });
  said.setAttribute('role', 'status');
  const row = element('div', { className: 'starting-buttons' });
  // Somebody may have uninstalled Sheep, Notes or Hello.
  const buttons = new Map([...BUTTONS, TERMINAL].filter(([, { app }]) => !app || os.records.get('apps', app)).map((one) => {
    const [label, input] = one;
    const button = element('button', { type: 'button', textContent: label });
    button.addEventListener('click', async () => {
      said.textContent = '';
      const answer = await os.controls.do('open', input, { by: 'person' });
      if (!answer.ok) {
        said.textContent = answer.message;
        return;
      }
      const name = input.screen === 'store' ? 'Store' : os.records.get('apps', input.app)?.name ?? input.app;
      heard(answer.was_open ? `${name} brought to the front` : `${name} opened`);
    });
    return [one, button];
  }));
  const finger = matchMedia(FINGER);
  const inOrder = () => {
    const order = (finger.matches ? [...BUTTONS, TERMINAL] : [TERMINAL, ...BUTTONS]).map((one) => buttons.get(one)).filter(Boolean);
    order.forEach((button, n) => button.classList.toggle('primary', n === 0));
    row.replaceChildren(...order);
  };
  inOrder();
  finger.addEventListener('change', inOrder);
  const mark = element('div', { className: 'starting-mark' });
  mark.innerHTML = anchor;
  const welcome = element(
    'div',
    { className: 'starting-welcome' },
    element(
      'div',
      { className: 'starting-inner' },
      mark,
      element('h1', { textContent: 'Welcome to Harbour OS' }),
      element('p', {
        textContent: 'This is a computer that lives in this browser, on this device. What you make stays here until this browser’s data is cleared, which the browser may also do by itself when the disk is nearly full.',
      }),
      element('p', { textContent: 'Play, write and keep files, get more apps, and let an AI do things for you, if you want one.' }),
      element('p', {
        className: 'muted',
        textContent: 'It is an experiment. Settings can download a copy of your work.',
      }),
      row,
      said,
    ),
  );
  into.append(welcome);
  return () => { finger.removeEventListener('change', inOrder); welcome.remove(); };
}

/**
 * Makes Welcome a screen, and closes it by itself when another window opens.
 * @param {() => boolean} ready whether what opens now is new, and not something coming back
 */
export function registerWelcome(os, ready) {
  const heard = makeHeard();
  os.desktop.screen('welcome', { title: 'Welcome', about: 'What this is, and where to begin', icon: anchor, draw: (into) => draw(os, into, heard) });

  const seen = new Set();
  let looked = false;
  const isWelcome = (window) => window.shows?.screen === 'welcome';
  os.starting.on(() => {
    if (!ready() || looked) return;
    looked = true;
    for (const window of os.records.all('windows')) seen.add(window.id);
  });
  os.records.on(({ kind, id, record }) => {
    if (kind !== 'windows' || !record || seen.has(id)) return;
    seen.add(id);
    if (!ready() || isWelcome(record)) return;
    // After this change has been told to everybody.
    queueMicrotask(() => {
      for (const window of os.records.all('windows').filter(isWelcome)) os.desktop.close(window.id);
    });
  });
}
