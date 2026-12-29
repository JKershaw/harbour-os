// Runs with for-node.cjs loaded, on this computer and inside WebContainers. Prints one line for each check, and `END`.
import { deepStrictEqual as same, rejects, throws } from 'node:assert';
import { spawn, spawnSync, exec, execSync, execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const home = process.cwd();
const node = 'node';
const check = async (name, fn) => {
  try {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(no, 15000, new Error('still waiting after 15 seconds')); });
    await Promise.race([fn(), late]);
    clearTimeout(timer);
    console.log(`ok ${name}`);
  } catch (error) {
    console.log(`FAILED ${name}: ${JSON.stringify(error.stack)}`);
  }
};
const text = (file) => fs.readFileSync(file, 'utf8');
const json = (bytes) => JSON.parse(String(bytes));
const ended = async (child) => {
  const seen = [];
  child.on('exit', (code) => seen.push(['exit', code]));
  child.on('close', (code) => seen.push(['close', code]));
  await once(child, 'close');
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  return seen;
};

await check('/bin/sh and /bin/bash are ours', () => {
  same(json(spawnSync('/bin/sh', ['-c', 'a b']).stdout), ['our sh', '-c', 'a b']);
  same(json(execFileSync('/bin/bash', ['x'])), ['our bash', 'x']);
});
await check('exec, execSync and shell: true are ours', async () => {
  same(json((await promisify(exec)('one two')).stdout), ['our sh', '-c', 'one two']);
  same(json(execSync('one two', { shell: '/bin/bash' })), ['our bash', '-c', 'one two']);
  same(json(spawnSync('one', ['two'], { shell: true }).stdout), ['our sh', '-c', 'one two']);
});
await check('a script that names /bin/sh gets ours, by path and by name', () => {
  same(json(execFileSync('mine/script', ['x'])), ['our sh', '-e', 'mine/script', 'x']);
  const PATH = `${path.join(home, 'mine')}:${process.env.PATH}`;
  same(json(execFileSync('script', ['x'], { env: { ...process.env, PATH } })), ['our sh', '-e', path.join(home, 'mine/script'), 'x']);
});
await check('an rg that was brought along is ours', async () => {
  const words = ['--files', '--glob', '*.js', '--sort=modified', '--no-ignore', '--hidden'];
  const brought = path.join(home, 'agent/vendor/ripgrep/x64-linux/rg');
  same(json(spawnSync(brought, words).stdout), ['our rg', ...words]);
  same(json((await promisify(execFile)(brought, words)).stdout), ['our rg', ...words]);
  same(json(execFileSync('./rg', ['x'], { cwd: 'native' })), ['our rg', 'x']);
});
await check("the person's own rg is left alone", () => same(String(execFileSync(path.join(home, 'mine/rg'))), 'my own rg\n'));

await check('spawn: output and errors in one file, closed at once by the parent', async () => {
  const fd = fs.openSync('one.txt', 'w');
  fs.writeSync(fd, 'head\n');
  const child = spawn(node, ['mine/both.js'], { stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  same([child.stdout, child.stderr, child.stdio], [null, null, [null, null, null]]);
  same(await ended(child), [['exit', 3], ['close', 3]]);
  same(text('one.txt').split('\n').sort(), ['', 'err', 'head', 'out']);
});
await check('spawn: the file is complete when exit comes', async () => {
  const fd = fs.openSync('much.txt', 'w');
  const child = spawn(node, ['mine/much.js'], { stdio: ['ignore', fd, 'pipe'] });
  fs.closeSync(fd);
  await once(child, 'exit');
  same(text('much.txt'), Array.from({ length: 20000 }, (_, n) => `line ${n} é\n`).join(''));
});
await check('spawn: a file beside a pipe that the caller reads', async () => {
  const handle = await open('two.txt', 'w');
  const child = spawn(node, ['mine/both.js'], { stdio: ['ignore', handle.fd, 'pipe'] });
  let errors = '';
  child.stderr.on('data', (bytes) => { errors += bytes; });
  same(await ended(child), [['exit', 3], ['close', 3]]);
  same([text('two.txt'), errors], ['out\n', 'err\n']);
  await handle.close();
});
await check('spawn: a write stream', async () => {
  const stream = fs.createWriteStream('three.txt');
  await once(stream, 'open');
  await ended(spawn(node, ['mine/both.js'], { stdio: ['ignore', stream, 'ignore'] }));
  same(text('three.txt'), 'out\n');
  stream.close();
});
await check('spawn: a file as input ends', async () => {
  fs.writeFileSync('in.txt', 'given é\n');
  const [from, to] = [fs.openSync('in.txt', 'r'), fs.openSync('four.txt', 'a')];
  same(await ended(spawn(node, ['mine/copy.js'], { stdio: [from, to, 'inherit'] })), [['exit', 0], ['close', 0]]);
  same(text('four.txt'), 'given é\n');
  fs.closeSync(from);
  fs.closeSync(to);
});
await check('spawn: a command that is missing', async () => {
  const fd = fs.openSync('five.txt', 'w');
  await rejects(once(spawn('not-there', [], { stdio: ['ignore', fd, fd] }), 'exit'), { code: 'ENOENT' });
  fs.closeSync(fd);
});
await check('spawn: /dev/null, opened as a file', async () => {
  const fd = fs.openSync('/dev/null', 'r+');
  same(await ended(spawn(node, ['mine/copy.js'], { stdio: [fd, fd, fd] })), [['exit', 0], ['close', 0]]);
  fs.closeSync(fd);
});
await check('spawnSync, execFileSync and execSync with files', () => {
  const [from, to] = [fs.openSync('in.txt', 'r'), fs.openSync('six.txt', 'w')];
  const result = spawnSync(node, ['mine/both.js'], { stdio: ['ignore', to, 'pipe'], encoding: 'utf8' });
  same([result.status, result.stdout, result.stderr], [3, null, 'err\n']);
  same(execFileSync(node, ['mine/copy.js'], { stdio: [from, to, 'pipe'] }), null);
  same(execSync('hello', { stdio: ['ignore', to, 'inherit'] }), null);
  throws(() => execFileSync(node, ['mine/both.js'], { stdio: ['ignore', to, 'pipe'] }), { status: 3, message: 'Command failed: node mine/both.js\nerr\n' });
  same(text('six.txt'), 'out\ngiven é\n["our sh","-c","hello"]\nout\n');
  fs.closeSync(from);
  fs.closeSync(to);
});
await check('spawn: something left running does not hold back the end', async () => {
  const fd = fs.openSync('seven.txt', 'w');
  const start = Date.now();
  const child = spawn(node, ['mine/leaves.js'], { stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  same(await ended(child), [['exit', 0], ['close', 0]]);
  same([text('seven.txt'), Date.now() - start < 5000], ['started\n', true]);
});
await check('spawn: a detached child goes on printing into its file after its parent has ended', async () => {
  const start = Date.now();
  same(spawnSync(node, ['mine/parent.js'], { stdio: 'ignore' }).status, 0);
  same(Date.now() - start < 1400, true);
  for (let n = 0; n < 100 && !text('eight.txt').includes('late'); n += 1) await new Promise((resolve) => { setTimeout(resolve, 100); });
  same(text('eight.txt'), 'early a b c\nlate undefined\n');
});
await check('spawn: a detached child is stopped, gives its code, and can be missing', async () => {
  const fd = fs.openSync('nine.txt', 'w');
  const options = { detached: true, stdio: ['ignore', fd, fd] };
  same(await ended(spawn(node, ['mine/both.js'], options)), [['exit', 3], ['close', 3]]);
  await rejects(once(spawn('not-there', [], options), 'exit'), { code: 'ENOENT' });
  fs.writeFileSync('nine.txt', '');
  const child = spawn(node, ['mine/hears.js'], options);
  for (let n = 0; n < 100 && !text('nine.txt'); n += 1) await new Promise((resolve) => { setTimeout(resolve, 100); });
  child.kill();
  same(await ended(child), [['exit', 7], ['close', 7]]);
  fs.closeSync(fd);
});
await check('run-line gives bash the line exactly as it was written', () => {
  const line = `printf 'a\\n\\\\' "é $x" 100%\necho 2`;
  const run = (env) => spawnSync(node, [path.join(home, '.harbour-os/lib/run-line.cjs')], { env: { ...process.env, ...env } });
  same(json(run({ HARBOUR_LINE: encodeURIComponent(line) }).stdout), ['bash', '-c', line, null]);
  same(run({}).status, 2);
  same(run({ HARBOUR_LINE: '100%' }).status, 2);
});
console.log('END');
process.exit(0);
