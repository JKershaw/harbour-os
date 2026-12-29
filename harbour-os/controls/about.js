// Built from canon/harbour-os/controls/arriving.md, "The short account", and permissions.md for what only the person can do.

import { hasEnded } from './small.js';

const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const listed = (all) => (all.length ? all.map((one) => `${one.name} (${one.id})`).join(', ') : 'none');

function forThePerson(from) {
  return [
    from.by !== 'person' && from.mayAnswer
      ? 'Only the person can answer a question about you.'
      : 'Only the person can answer a question, unless they said that you may.',
    'Only the person can do anything about accounts and keys, what git may do, and which sites go through our server.',
    'Only the person can let an AI in, and press Stop it.',
    'Only the person can press Try it at an AI, because it costs money.',
    'Only the person can make, name, duplicate, open, bring back or delete workspaces, take one over from another tab, or erase everything.',
    'Only the person can write in the Assistant’s chat.',
    'Only the person can change what an app is allowed, whether it starts again after a crash, where it hands out its files, and which app a command starts.',
  ];
}

export async function about(os, from, actions) {
  const workspace = (await os.files.workspace)?.name ?? null;
  const savedAt = os.files.state().at ?? null;
  const apps = os.records.all('apps').map((one) => ({ id: one.id, name: one.name ?? one.id }));
  const windows = os.records.all('windows').map((one) => ({ id: one.id, name: os.desktop.title(one.id) }));
  const running = os.records.all('programs').filter((one) => !hasEnded(one))
    .map((one) => ({ id: one.id, name: one.line ?? apps.find((app) => app.id === one.app)?.name ?? one.app }));
  const waiting = os.records.all('questions').map((one) => one.text);
  // Installing may ask the person, and answering is only for whoever they said may.
  const forYou = actions.filter((name) => from.by === 'person' || (name !== 'install' && (name !== 'answer' || from.mayAnswer)));
  const forPerson = forThePerson(from);
  const text = [
    `This is the workspace “${workspace}”. It lives in this browser alone, on this device, until its data is cleared.`,
    `Apps: ${listed(apps)}.`,
    `Open windows: ${listed(windows)}.`,
    `Running: ${listed(running)}.`,
    savedAt ? `Last saved ${new Date(savedAt).toISOString()}.` : 'It hasn’t been saved yet.',
    waiting.length ? `Waiting for the person: ${waiting.join(' | ')}` : 'Nothing waits for the person.',
    `You can use without a question: ${forYou.join(', ')}.`,
    forPerson.join(' '),
    'Next: `look` shows what is on the desktop, and `run` with `command` runs a command.',
  ].map(flat).join('\n');
  return { text, workspace, saved_at: savedAt, apps, windows, running, waiting, for_you: forYou, for_the_person: forPerson };
}
