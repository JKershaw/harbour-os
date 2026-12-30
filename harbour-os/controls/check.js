// Built from canon/harbour-os/controls.md and parts.md ("Controls checks input"): whether an input fits its action.
// What needs the records, such as whether a window exists, is in index.js.

import { find, names } from './actions.js';
import { trouble, some } from './trouble.js';

const bad = (message) => { throw trouble('bad_input', message); };
const quoted = (list) => some(list.map((one) => `\`${one}\``));
const given = (value) => value !== undefined && value !== null;

/** Gives the action and its input: without what wasn't given, and with the defaults that aren't 0. */
export function check(name, raw) {
  const action = find(name);
  if (!action) bad(`There is no action called \`${name}\`. There are: ${quoted(names)}.`);
  if (given(raw) && (typeof raw !== 'object' || Array.isArray(raw))) bad(`The input of \`${name}\` has to be an object, such as \`{ }\`.`);
  const { properties, required } = action.input;
  const input = Object.fromEntries(Object.entries(raw ?? {}).filter(([, value]) => given(value)));

  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(properties, key)) {
      const known = Object.keys(properties);
      bad(`\`${name}\` doesn't take \`${key}\`. ${known.length ? `It takes: ${quoted(known)}.` : 'It takes nothing.'}`);
    }
    // An id may be a number in somebody's records. It means the same thing.
    if (ID.includes(key) && typeof input[key] === 'number') input[key] = String(input[key]);
    // Whoever does the action hands this to a timer, which would take a larger number for none at all.
    if (key === 'seconds' && input[key] > LONGEST) input[key] = LONGEST;
    fits(`\`${key}\``, input[key], properties[key]);
  }
  for (const key of required) if (!Object.hasOwn(input, key)) bad(`\`${name}\` needs \`${key}\`. ${properties[key].description}`);
  RULES[name]?.(input);
  for (const [key, schema] of Object.entries(properties)) if (schema.default && !Object.hasOwn(input, key)) input[key] = schema.default;
  return { action, input };
}

const ID = ['app', 'window', 'program', 'question'];
/** The most seconds that the browser's timers can count, which count in 32 bits of milliseconds. */
export const LONGEST = Math.floor((2 ** 31 - 1) / 1000);
const KINDS = { string: 'a text', number: 'a number', integer: 'a whole number', boolean: 'true or false', array: 'a list', object: 'an object with names and values' };

function fits(what, value, schema) {
  const { type } = schema;
  const right = type === 'array' ? Array.isArray(value)
    : type === 'integer' ? Number.isInteger(value)
    : type === 'number' ? Number.isFinite(value)
    : type === 'object' ? typeof value === 'object' && value !== null && !Array.isArray(value)
    : typeof value === type;
  if (!right) bad(`${what} has to be ${KINDS[type]}. ${schema.description ?? ''}`.trim());
  if (schema.enum && !schema.enum.includes(value)) bad(`${what} can only be ${schema.enum.map((one) => `\`${one}\``).join(' or ')}.`);
  if (value < schema.minimum) bad(`${what} has to be ${schema.minimum} or more.`);
  if (value > schema.maximum) bad(`${what} has to be ${schema.maximum} or less.`);
  if (type === 'array') value.forEach((one, at) => fits(`${what}, number ${at + 1},`, one, schema.items));
}

function oneOf(name, input, keys) {
  const there = keys.filter((key) => key in input);
  if (there.length !== 1) bad(`\`${name}\` needs one of ${quoted(keys)}${there.length ? ', and not several' : ''}.`);
}
const onlyWith = (input, key, other) => { if (key in input && !(other in input)) bad(`\`${key}\` goes only with \`${other}\`.`); };
const filled = (input, key, example) => { if (!input[key].trim()) bad(`\`${key}\` is empty. ${example}`); };
const fullPath = (input, key) => { if (key in input && !input[key].startsWith('/')) bad(`\`${key}\` has to be a full path, such as \`/home/me/${input[key].replace(/^(~|\.)?\/+/, '') || 'notes.txt'}\`.`); };

const RULES = {
  open(input) {
    oneOf('open', input, ['app', 'screen', 'port']);
    onlyWith(input, 'args', 'app');
    onlyWith(input, 'new', 'app');
    onlyWith(input, 'about', 'screen');
  },
  run(input) { filled(input, 'command', 'It needs a line for `bash`, such as `ls -l`.'); fullPath(input, 'folder'); },
  close(input) { oneOf('close', input, ['window', 'finished']); },
  arrange(input) {
    if (input.tidy) {
      if (Object.keys(input).length > 1) bad('`tidy` puts all windows in order, so it goes with nothing else.');
      return;
    }
    if (!('window' in input)) bad(`\`arrange\` needs a \`window\`, or \`tidy\`: true for all of them. ${find('arrange').input.properties.window.description}`);
    if ('half' in input) for (const key of ['x', 'y', 'width', 'height', 'size']) if (key in input) bad(`\`half\` says where the window goes and how large it is, so it doesn't go with \`${key}\`.`);
  },
  view(input) {
    if (input.all && Object.keys(input).length > 1) bad('`all` shows every window, so it goes with nothing else.');
    if ('window' in input) for (const key of ['x', 'y', 'zoom']) if (key in input) bad(`\`view\` takes \`window\`, or any of \`x\`, \`y\` and \`zoom\`, and not both.`);
  },
  wait(input) {
    if (input.for === 'text' && !input.text) bad('To wait for a text, `wait` needs `text`, and it can\'t be empty.');
    if (input.for !== 'text' && 'text' in input) bad('`text` goes only with `for: "text"`.');
  },
  change(input) {
    oneOf('change', input, ['app', 'look']);
    onlyWith(input, 'settings', 'app');
    onlyWith(input, 'extraArgs', 'app');
    if ('app' in input && !('settings' in input) && !('extraArgs' in input)) bad('`change` needs `settings` or `extraArgs`, or both, to know what to change about the app.');
  },
  find(input) { filled(input, 'words', 'Say what to search for, such as `markdown slides`.'); },
  read_file(input) { fullPath(input, 'path'); },
  write_file(input) { fullPath(input, 'path'); },
  delete_file(input) { fullPath(input, 'path'); },
  install(input) {
    input.source = input.source.trim();
    if (!/^(npm|github|file|program):\S|^built-in:[a-z]+$|^https:\/\/\S+\.tgz$/i.test(input.source)) bad(`\`source\` has to start with what kind it is: \`npm:NAME\`, \`github:OWNER/PROJECT\`, \`file:PATH\` or \`program:ID\`. Or it is the full \`https\` address of a package file that ends in \`.tgz\`.`);
    for (const key of ['name', 'command']) if (key in input && !input.source.startsWith('program:')) bad(`\`${key}\` goes only with a \`source\` that is \`program:ID\`.`);
  },
};
