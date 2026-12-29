// What the stand-in says. The last thing that the person wrote chooses the talk, and the answers since then the step in it.
const text = (t) => ({ type: 'text', text: t }), think = (t) => ({ type: 'thinking', thinking: t }), use = (name, input) => ({ type: 'tool_use', name, input });
const list = (c) => typeof c === 'string' ? [text(c)] : c;
const run = (command, description, more) => use('Bash', { command, description, ...more });
const at = (cwd, f) => `${cwd}/${f}`;

const talks = [
  [/read this project/i, (d) => [
    [text('I\'ll look at what is there.'), use('Glob', { pattern: '**/*.js' }), use('Grep', { pattern: 'format', output_mode: 'files_with_matches' })],
    [use('Read', { file_path: at(d, 'package.json') }), use('Read', { file_path: at(d, 'lib/price.js') }), use('Read', { file_path: at(d, 'lib/cart.js') }), use('Read', { file_path: at(d, 'README.md') })],
    [text('This is **corner-shop**, a very small shop:\n\n- `lib/price.js` writes a price\n- `lib/cart.js` adds up what is in the cart\n- `server.js` shows it all on a page\n\n```js\nformat(1250); // "12.5 €"\n```\n\n| File | What it does |\n| --- | --- |\n| price.js | Prices |\n| cart.js | The cart |\n\nPrices lose a zero at the end. Shall I mend that?')],
  ]],
  [/run the tests/i, () => [
    [text('I\'ll run them.'), run('npm test', 'Run the tests')],
    [text('One of the two fails: `3.6 €` should be `3.60 €`.')],
  ]],
  [/mend it/i, (d) => [
    [text('Three files have to change.'), use('Edit', { file_path: at(d, 'lib/price.js'), old_string: '`${cents / 100} €`', new_string: '`${(cents / 100).toFixed(2)} €`', replace_all: false })],
    [use('Edit', { file_path: at(d, 'package.json'), old_string: '"version": "1.0.0"', new_string: '"version": "1.0.1"', replace_all: false })],
    [use('Write', { file_path: at(d, 'README.md'), content: '# Corner shop\n\nA very small shop. `npm start` opens it, and `npm test` tries it.\n\nPrices always have two places after the point.\n' })],
    [run('npm test 2>&1 | tail -12', 'Run the tests again')],
    [text('Now both tests pass. I changed `lib/price.js`, `package.json` and `README.md`.')],
  ]],
  [/start the server/i, () => [
    [run('npm start', 'Start the server', { run_in_background: true })],
    [run('sleep 1; curl -s localhost:4000 2>/dev/null || node -e "fetch(\'http://localhost:4000\').then(r=>r.text()).then(console.log)"', 'Ask it for its page')],
    [text('The shop is open at http://localhost:4000 and says: **Total: 7.10 €**.')],
  ]],
  [/long story/i, () => [[think('It should be long, so that there is time to press Escape.'), text(Array.from({ length: 400 }, (_, i) => `Sentence ${i + 1} of a story about a shop at a corner.`).join('\n\n'))]]],
  [/something slow/i, () => [[run('for i in $(seq 1 100); do echo "step $i"; sleep 1; done', 'Count slowly')], [text('It was stopped.')]]],
  [/how many lines/i, (d, said) => [[text(`You pasted ${said.split('\n').filter((l) => /^line \d+ /.test(l)).length} lines, and the last one is "${said.split('\n').filter((l) => /^line \d+ /.test(l)).pop() ?? ''}".`)]]],
  [/second agent/i, () => [
    [text('I\'ll give that to another one.'), use('Agent', { description: 'Count the files', prompt: 'You are the helper. Count the JavaScript files in this project.', subagent_type: 'general-purpose' })],
    [text('The helper says that there are **4** JavaScript files.')],
  ]],
  [/you are the helper/i, () => [
    [run('find . -name "*.js" -not -path "./node_modules/*" | wc -l', 'Count the files')],
    [text('There are 4 JavaScript files.')],
  ]],
  [/what did we do/i, (d, said, ask) => [[text(`We read the project, ran its tests and mended the prices. You have written to me ${ask.messages.filter((m) => m.role === 'user' && list(m.content).some((b) => b.type === 'text' && !/^\s*<(system-reminder|command|local-command)/.test(b.text) && !/^\[Request interrupted/.test(b.text))).length} times.`)]]],
];

exports.answer = (ask) => {
  const system = list(ask.system ?? '').map((b) => b.text).join('\n'), said = (m) => list(m.content).filter((b) => b.type === 'text' && !/^\s*<system-reminder>/.test(b.text)).map((b) => b.text).join('\n');
  if (ask.output_config?.format?.type === 'json_schema') { const { properties = {} } = ask.output_config.format.schema; return { pace: 1, blocks: [text(JSON.stringify(Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, v.type === 'boolean' ? false : v.type === 'array' ? [] : v.type === 'number' ? 0 : 'Corner shop']))))] }; }
  if (ask.max_tokens === 1) return { blocks: [text('Hi')] };
  const cwd = /working directory: (\S+)/i.exec(system + JSON.stringify(ask.messages).replaceAll('\\n', '\n'))?.[1] ?? '/home/me';
  let from = ask.messages.length - 1; while (from > 0 && !(ask.messages[from].role === 'user' && talks.some(([w]) => w.test(said(ask.messages[from]))))) from--;
  const words = said(ask.messages[from]), found = talks.find(([w]) => w.test(words)), step = ask.messages.slice(from).filter((m) => m.role === 'assistant').length;
  const steps = found?.[1](cwd, words, ask); return { blocks: steps?.[Math.min(step, steps.length - 1)] ?? [text('Hello! I am only a stand-in, and I know a few talks.')] };
};
