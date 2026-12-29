// Built from canon/harbour-os/controls/outside.md and settings.md: the part of Settings called
// "Let an AI on this computer in". Settings draws the heading.

import { BLOCKED } from './connection.js';

/** The two commands to paste. They work in bash, zsh and, with `curl.exe`, in PowerShell. */
export function commands(origin, windows) {
  const file = '"$HOME/harbour-bridge.mjs"';
  return [
    { title: 'Download the file', text: `${windows ? 'curl.exe' : 'curl'} -fsSL ${origin}/harbour-bridge.mjs -o ${file}` },
    { title: 'Add it to Claude Code', text: `claude mcp add --scope user harbour -- node ${file}` },
  ];
}

function make(tag, { text, ...attributes } = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  node.append(...children);
  return node;
}

function commandRow({ title, text }, said) {
  const code = make('code', { text, class: 'outside-code' });
  const button = make('button', { type: 'button', text: 'Copy', class: 'outside-copy', 'aria-label': `Copy the command: ${title}` });
  let timer;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
      said.textContent = `Copied the command: ${title}`;
    } catch {
      getSelection().selectAllChildren(code);
      button.textContent = 'Selected';
      said.textContent = `Selected the command: ${title}. Copy it with the keyboard or the menu.`;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = 'Copy';
      said.textContent = ''; // so that the next press is heard too
    }, 2000);
  });
  return make('li', {}, make('span', { text: title }), make('div', { class: 'outside-command' }, code, button));
}

/** A button that is for the person alone, because it is about letting an AI in. */
function personButton(text, label, press, primary) {
  // Settings has other buttons with these words, such as GitHub's, so the name says what this one is about.
  const button = make('button', { type: 'button', text, 'aria-label': label, 'data-person': '', ...(primary ? { class: 'primary' } : {}) });
  button.addEventListener('click', press);
  return button;
}

/** Draws into `element`, and gives a function that ends it. */
export function drawPanel(element, connection, { blocked }) {
  const windows = /Windows/.test(navigator.userAgent);
  const now = make('div', { class: 'outside-now', role: 'status' });
  const warning = make('p', { class: 'outside-problem' });
  warning.hidden = true;
  const said = make('p', { class: 'outside-said', role: 'status' }); // what a press on Copy did

  const root = make('div', { class: 'outside-panel' },
    make('p', { text: 'Claude, or another AI program that speaks MCP, can use this desktop while you watch. The AI program has to run on the same computer as this browser. Nothing between the two passes over the internet, but what the AI program reads here it sends to whoever runs its AI.' }),
    make('ol', { class: 'outside-steps' },
      ...commands(location.origin, windows).map((command) => commandRow(command, said)),
      make('li', { text: 'Start Claude Code, ask it to use Harbour OS, and press Connect here.' })),
    make('p', { class: 'muted', text: `The file needs Node. ${windows ? 'Paste the commands into PowerShell. ' : ''}For another AI program, have it run node with the path of the file.` }),
    make('p', { class: 'muted', text: 'Chrome may ask whether this page may reach your local network. Allow it: that is how it reaches the file. If you once said no, connecting fails at once until you allow it in the site settings, which the icon left of the address opens.' }),
    warning,
    now,
    said);

  void Promise.resolve(blocked()).then((yes) => {
    if (!yes || connection.state().problem === BLOCKED) return;
    warning.textContent = BLOCKED;
    warning.hidden = false;
  });

  let drawn = '';
  function update({ phase, name, code, mayAnswer, problem, reached }) {
    const key = JSON.stringify([phase, name, code, mayAnswer, problem, reached]);
    if (key === drawn) return;
    drawn = key;
    if (problem === BLOCKED) warning.hidden = true; // said once, by the button
    const hadFocus = now.contains(document.activeElement);
    let lines;
    let button;
    if (phase === 'idle') {
      lines = [
        problem ? make('p', { class: 'outside-problem', text: problem }) : null,
        make('p', { class: 'muted', text: 'No AI from this computer is connected.' }),
      ];
      button = personButton('Connect', 'Connect an AI on this computer', connection.connect, true);
    } else if (phase === 'connecting') {
      lines = [make('p', { text: reached
        ? 'Reached the file. Waiting for your AI program to say its name…'
        : 'Looking for the file on this computer… If your browser asks about your local network, press Allow.' })];
      // Once the file is reached it is this tab's, and another one is told to press Disconnect here.
      button = reached
        ? personButton('Disconnect', 'Disconnect the AI on this computer', connection.disconnect)
        : personButton('Cancel', 'Cancel connecting an AI', connection.disconnect);
    } else if (phase === 'asking') {
      lines = [
        make('p', {}, make('strong', { text: name }), ' is asking to use your desktop. Its code is'),
        make('p', { class: 'outside-number', text: code }),
        make('p', { class: 'muted', text: 'Check that your AI program says the same code, then answer the question.' }),
      ];
      button = personButton('Disconnect', `Disconnect ${name}`, connection.disconnect);
    } else if (phase === 'connected') {
      lines = [
        make('p', { class: 'outside-in' }, make('span', { class: 'outside-dot', 'aria-hidden': 'true' }), make('strong', { text: name }), ' is connected.'),
        make('p', { class: 'muted', text: mayAnswer ? 'It may also answer questions for you.' : 'Questions are yours to answer.' }),
      ];
      button = personButton('Disconnect', `Disconnect ${name}`, connection.disconnect);
    } else {
      lines = [make('p', { text: `The connection to ${name} broke. Trying again…` })];
      button = personButton('Disconnect', `Disconnect ${name}`, connection.disconnect);
    }
    now.replaceChildren(...lines.filter(Boolean), button);
    if (hadFocus) button.focus({ preventScroll: true });
  }

  element.append(root);
  update(connection.state());
  const off = connection.on(update);
  return () => {
    off();
    root.remove();
  };
}
