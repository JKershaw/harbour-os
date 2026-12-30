// Built from canon/harbour-os/apps.md, "Apps" and "The store": the work on an app's folder that has to be done inside the runtime.
//
// `program` is the text of a small Node program. It is written into /home/me/.harbour-os/apps before it is used, gets its
// job from the variable HARBOUR_APPS_JOB, and leaves its answer in a file. It is text, because the page has to hand it over.
//
// In an app's folder, `.harbour-app/app.json` holds what is known about the app and `.harbour-app/code.txt` the paths of its
// code, one on each line. Everything else in the folder is the app's data.

export const program = String.raw`'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const job = JSON.parse(decodeURIComponent(process.env.HARBOUR_APPS_JOB));
delete process.env.HARBOUR_APPS_JOB;
const CODE = '.harbour-app/code.txt';
const there = (file) => { try { return fs.lstatSync(file); } catch { return null; } };
const gone = (file) => fs.rmSync(file, { recursive: true, force: true, maxRetries: 3 });
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
const above = (rel) => path.posix.dirname(rel);

/** Every file and link under a folder, by its path from there. */
function files(root) {
  const all = [];
  const walk = (rel) => {
    for (const one of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const next = rel ? rel + '/' + one.name : one.name;
      if (one.isDirectory()) walk(next); else all.push(next);
    }
  };
  if (there(root)) walk('');
  return all;
}

/** Moves files from one folder to another, whole folders at once where everything in them goes along. */
function move(list, from, to) {
  const wanted = new Set(list);
  const folders = new Set();
  for (const rel of list) for (let up = above(rel); up !== '.' && !folders.has(up); up = above(up)) folders.add(up);
  const whole = new Map();
  const isWhole = (rel) => {
    if (!whole.has(rel)) {
      whole.set(rel, fs.readdirSync(path.join(from, rel), { withFileTypes: true })
        .every((one) => (one.isDirectory() ? folders.has(rel + '/' + one.name) && isWhole(rel + '/' + one.name) : wanted.has(rel + '/' + one.name))));
    }
    return whole.get(rel);
  };
  const go = (rel) => {
    fs.mkdirSync(path.join(to, rel), { recursive: true });
    for (const one of fs.readdirSync(path.join(from, rel), { withFileTypes: true })) {
      const next = rel ? rel + '/' + one.name : one.name;
      if (one.isDirectory()) {
        if (!folders.has(next)) continue;
        if (isWhole(next) && !there(path.join(to, next))) fs.renameSync(path.join(from, next), path.join(to, next));
        else { go(next); try { fs.rmdirSync(path.join(from, next)); } catch {} }
      } else if (wanted.has(next)) fs.renameSync(path.join(from, next), path.join(to, next));
    }
  };
  if (there(from)) go('');
}

function run(command, args, folder, env) {
  return new Promise((done, fail) => {
    let said = '';
    const child = spawn(command, args, { cwd: folder, env: env || process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    const hear = (piece) => { said = (said + piece).slice(-20000); };
    child.stdout.on('data', hear);
    child.stderr.on('data', hear);
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done(said) : fail(Object.assign(new Error(command + ' ended with ' + code), { said, code }))));
  });
}

const kinds = {
  /** Gets everything an app consists of into a folder of its own. */
  async fetch({ to, clone, copy, only, modules, npm }) {
    const answer = {};
    const token = process.env.GITHUB_TOKEN;
    // Nothing but git gets to see the token: a package can run a script of its own while it is installed.
    delete process.env.GITHUB_TOKEN;
    if (clone) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      const env = Object.assign({}, process.env, token ? { GITHUB_TOKEN: token } : {});
      delete env.HARBOUR_ASK;
      const args = ['clone', '--quiet', '--depth', '1'].concat(clone.ref ? ['--branch', clone.ref] : [], [clone.address, to]);
      try {
        await run('git', args, path.dirname(to), env).catch(async (error) => {
          // The option --branch takes a branch or a tag. A commit, whole or shortened, needs all of the history.
          if (!/^[0-9a-f]{7,40}$/i.test(clone.ref || '')) throw error;
          gone(to);
          await run('git', ['clone', '--quiet', clone.address, to], path.dirname(to), env);
          await run('git', ['checkout', '--quiet', '--detach', clone.ref], to, env);
        });
      } catch (error) { throw Object.assign(error, { step: 'git' }); }
      answer.commit = (await run('git', ['rev-parse', 'HEAD'], to)).trim();
    }
    if (copy && only) {
      // Of what was kept from the home folder: the file that is started, and what was ticked beside it.
      for (const rel of only) {
        if (!there(path.join(copy, rel))) continue;
        fs.mkdirSync(path.join(to, path.dirname(rel)), { recursive: true });
        fs.cpSync(path.join(copy, rel), path.join(to, rel), { recursive: true, verbatimSymlinks: true });
      }
    } else if (copy) {
      const about = there(copy);
      if (!about) throw Object.assign(new Error('There is nothing at ' + copy + '.'), { step: 'copy' });
      const skip = new Set(['node_modules', '.git', '.harbour-app']);
      // Without a package.json nothing would bring them back.
      if (modules) skip.delete('node_modules');
      fs.cpSync(copy, to, { recursive: true, verbatimSymlinks: true, filter: (one) => one === copy || !skip.has(path.basename(one)) });
    }
    if (npm) {
      const wanted = JSON.parse(fs.readFileSync(path.join(to, 'package.json'), 'utf8'));
      const needs = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'workspaces'].some((kind) => wanted[kind] && Object.keys(wanted[kind]).length);
      if (npm.length || needs) {
        // npm's cache is held in memory, so it goes as soon as npm has ended.
        const cache = '/tmp/harbour-apps-npm-' + process.pid;
        const args = ['install'].concat(npm, ['--no-audit', '--no-fund', '--no-progress', '--no-update-notifier', '--loglevel=error', '--color=false', '--cache', cache]);
        try {
          await run('npm', args, to).catch((error) => {
            // Two packages that want different versions of a third usually get along all the same.
            if (!/ERESOLVE/.test(error.said || '')) throw error;
            return run('npm', args.concat('--force'), to);
          });
        } catch (error) { throw Object.assign(error, { step: 'npm' }); } finally { gone(cache); }
      }
    }
    return answer;
  },

  /** Runs one command in an app's folder, such as its build. */
  async run({ command, args, folder }) {
    return { said: await run(command, args, folder) };
  },

  /** Puts new code in the place of the old, and leaves the data. If that fails, the old code is back. */
  swap({ from, to, own }) {
    const old = job.old;
    const fresh = there(to) === null;
    // It stayed until now, because some projects look for it while they are installed or built.
    gone(path.join(from, '.git'));
    let list = files(from);
    // An app that is installed from its own folder: what the person wrote there isn't touched and isn't ours to delete.
    if (own) list = list.filter((rel) => rel.startsWith('node_modules/') || rel.startsWith('.harbour-app/') || !there(path.join(to, rel)));
    const before = lines(path.join(to, CODE));
    const known = new Set(before);
    if (!list.includes(CODE)) list.push(CODE);
    list = list.filter((rel) => {
      if (known.has(rel) || !there(path.join(to, rel))) return true;
      if (/^(node_modules|\.harbour-app)\//.test(rel)) { gone(path.join(to, rel)); return true; }
      // The person's data has the same name as a new file. The data stays.
      return false;
    });
    fs.mkdirSync(path.join(from, '.harbour-app'), { recursive: true });
    fs.writeFileSync(path.join(from, CODE), list.join('\n') + '\n');
    try {
      fs.mkdirSync(old, { recursive: true });
      fs.mkdirSync(to, { recursive: true });
      move(before, to, old);
      fs.writeFileSync(path.join(old, '.new.txt'), list.join('\n') + '\n');
      move(list, from, to);
      for (const rel of list) if (!there(path.join(to, rel))) throw new Error('A file is missing after moving: ' + rel);
      fs.renameSync(old, old + '.done');
    } catch (error) {
      back({ old, to });
      if (fresh) gone(to);
      throw error;
    }
    gone(old + '.done');
    gone(from);
    return { files: list.length };
  },

  /** What the tab was closed in the middle of. */
  tidy({ apps }) {
    if (!there(apps)) return {};
    for (const name of fs.readdirSync(apps)) {
      const id = /^\.old-(.+)$/.exec(name);
      if (id && !name.endsWith('.done')) back({ old: path.join(apps, name), to: path.join(apps, id[1]) });
    }
    for (const name of fs.readdirSync(apps)) if (/^\.(installing-|old-|dropped$)/.test(name)) gone(path.join(apps, name));
    return {};
  },

  /** Deletes an app: only its code, or everything, also what it has at other places. Gives what is still there afterwards. */
  async remove({ folder, data, places = [] }) {
    if (data) {
      const all = [folder, ...places];
      all.forEach(gone);
      // Something that it had started may just have been writing its last file.
      await new Promise((done) => setTimeout(done, 400));
      all.forEach(gone);
      return { left: all.filter(there) };
    }
    if (there(folder)) {
      const away = job.old + '.done';
      gone(away);
      move(lines(path.join(folder, CODE)), folder, away);
      gone(away);
      gone(path.join(folder, '.harbour-app'));
      if (!files(folder).length) gone(folder);
    }
    return { left: [] };
  },

  gone({ paths }) {
    for (const one of paths) {
      gone(one);
      const up = path.dirname(one);
      if (path.basename(up) === '.dropped' && there(up)) { try { fs.rmdirSync(up); } catch {} }
    }
    return {};
  },

  /** What an app may bring along that must not be written over. */
  data({ folder, examples, makes }) {
    const made = [];
    for (const [rel, text] of Object.entries(examples || {})) {
      const top = rel.split('/')[0];
      if (there(path.join(folder, top)) && !made.includes(top)) continue;
      made.push(top);
      fs.mkdirSync(path.join(folder, path.dirname(rel)), { recursive: true });
      fs.writeFileSync(path.join(folder, rel), text);
    }
    return { makes: makes ? there(path.join(folder, makes)) !== null : false };
  },

  /** Writes one small file for each command of an app, and takes away those that no app has any more. */
  commands({ folder, files }) {
    fs.mkdirSync(folder, { recursive: true });
    const bash = '/home/me/.harbour-os/bin/bash';
    for (const { name, app, file, settings, always } of files) {
      let head = Buffer.alloc(0);
      try { head = fs.readFileSync(file).subarray(0, 300); } catch {}
      const first = head.toString('utf8').split('\n')[0].trim();
      const asked = (/^#!\s*(?:\S*\/env\s+(?:-S\s+)?)?(.+)$/.exec(first) || [])[1];
      const words = asked ? asked.split(/\s+/) : [];
      const runner = (words[0] || '').split('/').pop();
      let start = ['node', /^node(js)?$/.test(runner) ? words.slice(1).concat(file) : [file]];
      if (/^(ba|da|z)?sh$/.test(runner) || (!runner && file.endsWith('.sh'))) start = [bash, [file]];
      else if (runner.startsWith('python')) start = ['python3', [file]];
      // A native one is started as it is, so that the runtime says what it says about those.
      else if ((head[0] === 0x7f && head[1] === 0x45) || (head[0] === 0x4d && head[1] === 0x5a && head[2] < 0x20)) start = [file, []];
      const text = [
        '#!/usr/bin/env node',
        '// app ' + app,
        "'use strict';",
        // Not require: under a package.json that says it is a module, a file without an ending is read as one.
        "import('node:child_process').then(({ spawn }) => {",
        // What somebody sets on their own line counts more than the app's settings, and less than what it always gets.
        'const env = Object.assign({}, ' + JSON.stringify(settings) + ', process.env, ' + JSON.stringify(always) + ');',
        'const child = spawn(' + JSON.stringify(start[0]) + ', ' + JSON.stringify(start[1]) + ".concat(process.argv.slice(2)), { stdio: 'inherit', env });",
        "process.on('SIGINT', () => {});",
        "for (const name of ['SIGTERM', 'SIGHUP']) process.on(name, () => child.kill(name));",
        "child.on('error', (error) => { console.error(error.message); process.exit(127); });",
        "child.on('exit', (code, signal) => { if (!signal) process.exit(code); process.removeAllListeners(signal); process.kill(process.pid, signal); });",
        '});',
        '',
      ].join('\n');
      const to = path.join(folder, name);
      fs.writeFileSync(to + '.new~', text, { mode: 0o755 });
      fs.renameSync(to + '.new~', to);
    }
    const wanted = new Set(files.map((one) => one.name));
    for (const one of fs.readdirSync(folder)) if (!wanted.has(one)) gone(path.join(folder, one));
    return {};
  },

  /** For the form of "Keep as an app": how large it is, its pictures, and in the home folder what else there is. */
  measure({ folder, only, modules }) {
    const skip = new Set(['.git', '.harbour-app']);
    if (!modules) skip.add('node_modules');
    const pictures = [];
    let seen = 0;
    const weigh = (rel) => {
      const about = there(path.join(folder, rel));
      if (!about) return 0;
      if (!about.isDirectory()) {
        if (pictures.length < 100 && !/(^|\/)node_modules\//.test(rel) && /\.(svg|png|jpe?g|gif|webp|avif|ico)$/i.test(rel)) pictures.push(rel);
        return about.size;
      }
      let all = 0;
      let names = [];
      try { names = fs.readdirSync(path.join(folder, rel)); } catch {}
      for (const name of names) if (!skip.has(name) && (seen += 1) < 50000) all += weigh(rel ? rel + '/' + name : name);
      return all;
    };
    if (!only) return { size: weigh(''), pictures: pictures.sort(), others: [] };
    const size = weigh(only);
    const others = fs.readdirSync(folder, { withFileTypes: true })
      .filter((one) => !one.name.startsWith('.') && one.name !== only && !['apps', 'node_modules'].includes(one.name))
      .map((one) => ({ name: one.name, folder: one.isDirectory(), size: weigh(one.name) }));
    return { size, pictures: pictures.sort(), others };
  },

  size({ folder, places = [] }) {
    const code = new Set(lines(path.join(folder, CODE)));
    const answer = { code: 0, data: 0 };
    for (const rel of files(folder)) {
      const size = there(path.join(folder, rel)).size;
      if (code.has(rel)) answer.code += size; else answer.data += size;
    }
    for (const place of places) {
      const about = there(place);
      if (about && !about.isDirectory()) answer.data += about.size;
      else for (const rel of files(place)) answer.data += there(path.join(place, rel)).size;
    }
    return answer;
  },
};

function back({ old, to }) {
  if (!there(old)) return;
  const list = path.join(old, '.new.txt');
  for (const rel of lines(list)) {
    // It may never have got there, and there may be something else on the way to it.
    if (there(path.join(to, rel))) gone(path.join(to, rel));
    for (let up = above(rel); up !== '.'; up = above(up)) { try { fs.rmdirSync(path.join(to, up)); } catch { break; } }
  }
  gone(list);
  move(files(old), old, to);
  gone(old);
}

(async () => {
  let answer;
  try { answer = { done: await kinds[job.kind](job) }; } catch (error) {
    answer = { failed: { message: error.message, said: error.said || '', step: error.step || job.kind, code: error.code } };
  }
  fs.writeFileSync(job.answer + '.new', JSON.stringify(answer));
  fs.renameSync(job.answer + '.new', job.answer);
})();
`;

// Not `.harbour-os/apps`: that one is in every program's PATH, and holds the apps' commands.
const PLACE = '/home/me/.harbour-os/apps-work';
const decoder = new TextDecoder();
let count = 0;

/**
 * Does one job inside the runtime.
 * @param {object} os
 * @param {{ kind: string }} job
 * @param {{ env?: object, signal?: AbortSignal }} [more]
 * @returns {Promise<object>} what the job gives. When it fails, the `Error` has `step` and `said`, what the program printed
 */
export async function work(os, job, { env = {}, signal } = {}) {
  const { runtime, programs } = os;
  count += 1;
  const answer = `${PLACE}/${Date.now().toString(36)}-${count}.json`;
  const doIt = async () => {
    signal?.throwIfAborted();
    // Written each time: at every start, and whenever somebody cleans up, that folder is empty.
    // The commands are written while something else may be at work, so they have a copy of their own.
    const script = `${PLACE}/${job.kind === 'commands' ? 'commands' : 'work'}.cjs`;
    await runtime.files.write(script, program);
    const running = await runtime.run({
      command: 'node',
      args: [script],
      folder: '/home/me',
      env: { ...env, HARBOUR_APPS_JOB: encodeURIComponent(JSON.stringify({ ...job, answer })) },
      size: { cols: 120, rows: 30 },
    });
    let said = '';
    running.onOutput((text) => { said = (said + text).slice(-2000); });
    const stop = () => Promise.resolve(running.force()).catch(() => {});
    signal?.addEventListener('abort', stop, { once: true });
    if (signal?.aborted) stop();
    const { code } = await running.ended;
    signal?.removeEventListener('abort', stop);
    signal?.throwIfAborted();
    const text = await runtime.files.read(answer).catch(() => null);
    if (!text) throw Object.assign(new Error(`The work on an app’s files ended early (code ${code})`), { said, step: job.kind });
    runtime.files.remove(answer).catch(() => {});
    const { done, failed } = JSON.parse(typeof text === 'string' ? text : decoder.decode(text));
    if (failed) throw Object.assign(new Error(failed.message), { said: failed.said, step: failed.step, number: failed.code });
    return done;
  };
  return programs.guard(doIt());
}
