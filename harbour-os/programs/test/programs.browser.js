// Page: harbour-os/programs.md. With real programs in the real runtime, in a real browser. `node --test`, half a minute, after `npm run build`.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './real-page.js';

let real;
before(async () => { real = await open(); }, { timeout: 90000 });
after(() => real?.close());

test('with real programs', { concurrency: 4 }, async (t) => {
  const inside = (name, fn) => new RegExp(process.env.ONLY ?? '').test(name) && t.test(name, { timeout: 55000 }, async () => {
    for (const [what, got, wanted] of await real.page.evaluate(fn)) assert.deepEqual(got, wanted, what);
  });
  await Promise.all([
    inside('lines typed ahead of a busy program run one after another', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'cd apps\nnode -e "setTimeout(()=>console.log(\'slept\'),1800)"\n');
      for (const one of ['L1', 'L2']) type(p, `echo ${one}\n`);
      await sleep(1500);
      type(p, 'echo L3\n');
      await sleep(300);
      type(p, 'pwd\necho L4 "a  b"\n');
      await says(p, 'L4 a');
      const said = os.programs.text(p).split('\n').filter((line) => /^(slept|L\d.*|\/home.*)$/.test(line));
      return [['in order', said, ['slept', 'L1', 'L2', 'L3', '/home/me/apps', 'L4 a  b']]];
    }),
    inside('answers go to a program that asks, and the next line to the shell', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'node ask.js\n');
      await says(p, 'name?');
      type(p, 'Ada\n');
      await says(p, 'age?');
      type(p, '36\n');
      await says(p, 'Ada is 36');
      type(p, 'echo done-$HOME\n');
      await says(p, 'done-/home/me\n');
      const text = os.programs.text(p);
      return [['answered', text.includes('\nAda is 36\n'), true]];
    }),
    inside('a program that reads plainly gets every line', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'node cooked.js\n');
      await says(p, '\nsay');
      await sleep(800);
      for (const one of ['one', 'two', 'three']) {
        for (const key of `${one}\r`) os.programs.type(p, key);
        await says(p, `got ${one}`);
        await sleep(400);
      }
      await says(p, '❯');
      type(p, 'cat\nfirst\nsecond\n');
      await until(() => os.programs.text(p).split('\nsecond').length === 3, 'both lines');
      type(p, '\x03');
      type(p, 'echo after\n');
      await says(p, '\nafter');
      os.programs.type(p, '\x1b[200~echo pasted one\recho pasted two\r\x1b[201~');
      await says(p, '\npasted two');
      type(p, 'exit 3\n');
      await state(p, 'stopped');
      return [['exit', rec(p).exit, 3], ['asked', rec(p).asked, true]];
    }),
    inside('the actions run and stop, with our bash', async () => {
      const { run } = os.actions;
      const from = { by: 'assistant' };
      const a = await run({ command: 'printf "%s\\n" "a\\b" é | wc -l\ncd apps && ls | sort -r | head -1', seconds: 20 }, from);
      const b = await run({ command: 'no-such-thing --x', seconds: 20 }, from);
      const c = await run({ command: 'no-such-thing --x' }, from);
      await until(() => rec(c.program).state === 'crashed');
      const d = await run({ command: 'echo begun; sleep 30', seconds: 6 }, from);
      const stopped = os.actions.stop({ program: d.program });
      await state(d.program, 'stopped');
      return [['text', a.text, '2\ntool'], ['exit', a.exit, 0], ['same window', b.window, a.window], ['missing', b.exit, 127],
        ['why', rec(c.program).why, 'There is no command called `no-such-thing`.'],
        ['so far', [d.ended, d.text], [false, 'begun']], ['stop', stopped, { state: 'stopping' }]];
    }),
    inside('pages belong to who serves them', async () => {
      const hello = os.programs.start('hello').program;
      await until(() => rec(hello).pages.length, 'a page');
      const { port } = rec(hello).pages[0];
      const shell = os.programs.start('terminal').program;
      type(shell, 'node server.js 3777\n');
      await until(() => rec(shell).pages.length, 'a page from the shell');
      const line = os.programs.start('terminal', { line: 'node server.js 3888 & node server.js 3889' }).program;
      await until(() => rec(line).pages.length === 2, 'two pages');
      type(shell, '\x03');
      await until(() => !rec(shell).pages.length, 'the page goes');
      const alive = rec(shell).state;
      type(shell, 'node server.js 3777\n');
      await until(() => rec(shell).pages.length, 'the page again');
      await os.programs.stop(line);
      await os.programs.stop(shell);
      await os.runtime.quietly(`curl http://localhost:${port}/crash`);
      await state(hello, 'crashed');
      return [['alive', alive, 'running'], ['serves', os.records.get('apps', 'hello').serves, true], ['no pages', [hello, shell, line].map((id) => rec(id).pages.length), [0, 0, 0]],
        ['exit', rec(hello).exit, 1], ['port', port >= 4001, true]];
    }),
    inside('starting: a missing command, an app’s own command, one that is deaf, and the size', async () => {
      const none = os.programs.start('nosuch').program;
      const tool = os.programs.start('tool', { args: ['c\\d'] }).program;
      os.programs.resize(tool, { cols: 61, rows: 20 });
      const deaf = os.programs.start('deaf');
      await state(none, 'crashed');
      await state(tool, 'stopped');
      await says(deaf.program, 'ready');
      const again = os.programs.startAgain(deaf.program);
      await state(again.program, 'running');
      const bad = os.programs.start('terminal', { folder: '/home/me/none' }).program;
      await state(bad, 'crashed');
      return [['missing', [rec(none).why, rec(none).exit], ['There is no command called `nosuch`.', 127]],
        ['tool', os.programs.text(tool).startsWith('tool a b c') && os.programs.text(tool).endsWith('/home/me/apps/tool 61'), true],
        ['old', [rec(deaf.program).state, rec(deaf.program).exit], ['stopped', 137]], ['window', again.window, deaf.window],
        ['folder', rec(bad).why, 'There is no folder `/home/me/none`.']];
    }),
    inside('keys one by one, faster than the shell', async () => {
      const { program: p } = os.programs.start('terminal');
      for (const key of 'echo k1\recho k2\rcd apps\rpwd\r') {
        os.programs.type(p, key);
        await sleep(15);
      }
      await says(p, '\n/home/me/apps\n');
      os.programs.type(p, '\x1b[A');
      await sleep(100);
      os.programs.type(p, '\r');
      await until(() => os.programs.text(p).split('\n/home/me/apps').length === 3, 'the line from the history');
      return [['each alone', os.programs.text(p).split('\n').filter((line) => /^(k\d|\/home.*)$/.test(line)), ['k1', 'k2', '/home/me/apps', '/home/me/apps']]];
    }),
    inside('Ctrl+C takes along what was typed before it, and nothing after, as in any terminal', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'node -e "setInterval(()=>{},1000)"\n');
      await sleep(1800);
      type(p, 'echo A1\n');
      await sleep(500);
      type(p, '\x03');
      type(p, 'echo A2\n');
      await says(p, '\nA2');
      return [['only the second', os.programs.text(p).split('\n').filter((line) => /^A\d/.test(line)), ['A2']]];
    }),
    inside('a program that reads keys itself gets a text and its Enter apart', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'node keys.js\n');
      await says(p, 'ready'); // from here on it reads keys itself; before, the terminal gives it a whole line
      type(p, 'hello\n');
      await says(p, 'keys: ["h');
      await says(p, '"\\r"');
      type(p, 'q');
      await says(p, 'bye');
      return [['apart', os.programs.text(p).includes('keys: ["hello"]') && os.programs.text(p).includes('keys: ["\\r"]'), true]];
    }),
    inside('npm install -g', async () => {
      const { program: p } = os.programs.start('terminal');
      type(p, 'npm install -g ./global\ngreet\n');
      await says(p, '\ngreetings', 40000);
      return [];
    }),
  ]);
});
