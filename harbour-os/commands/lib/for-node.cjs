// Built from canon/harbour-os/commands.md, "What the desktop does for them", and canon/packs/shell-commands.md, "Who
// gets which shell".
//
// It is `.harbour-os/lib/for-node.cjs`, loaded into every Node program with `NODE_OPTIONS=--require`. It does four things.
//
// 1. The shell.
// The runtime gives its own shell to a Node program that asks for `/bin/sh` or `/bin/bash`, which includes `exec`,
// `execSync` and `shell: true`, and to one that starts a script by its path when the script names one of those two.
// `/bin` can't be written to. So all of those are led to our `bash` here.
//
// 2. Files. The output of a child reaches a file that was opened for it, and a file given as its input ends. In the
// runtime the child gets a pipe for this, and this program copies between the pipe and the file.
//
// 3. `rg`. Coding agents bring a native one, which can't run there. They get ours.
//
// 4. The last step of a sign-in, canon/harbour-os/programs.md. What a service refuses to a web page goes through the relay
// of our server. It is loaded only when it is needed.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');
const { syncBuiltinESMExports } = require('node:module');
const { fileURLToPath } = require('node:url');

const bin = path.join(__dirname, '..', 'bin');
const NAMED = /^(?:\/usr)?\/bin\/(sh|bash)$/;
const SCRIPT = /^#![ \t]*(?:\/usr)?\/bin\/(sh|bash)(?:[ \t]+([^\r\n]*))?\r?\n/;

/** Ours for one of the two, and anything else as it is. */
const ours = (file) => {
  const name = typeof file === 'string' && NAMED.exec(file)?.[1];
  return name ? path.join(bin, name) : file;
};

const folderOf = (cwd) => (cwd instanceof URL ? fileURLToPath(cwd) : cwd ?? process.cwd());

/** Whether this is an `rg` that somebody brought along and that can't run here: in a package of ripgrep, or native. */
function isBroughtRg(file, cwd) {
  if (typeof file !== 'string' || !file.includes('/') || path.basename(file) !== 'rg') return false;
  const full = path.resolve(folderOf(cwd), file);
  if (full === path.join(bin, 'rg')) return false;
  if (/\/(?:vendor|@vscode)\/ripgrep[^/]*\//.test(full)) return true;
  return startOf(full, 4) === '\x7fELF';
}

/** The first bytes of a file, or nothing if it can't be read. */
function startOf(full, length) {
  try {
    const fd = fs.openSync(full, 'r');
    try {
      const bytes = Buffer.alloc(length);
      return bytes.toString('latin1', 0, fs.readSync(fd, bytes, 0, length, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

const mayRun = (full) => {
  const stat = fs.statSync(full, { throwIfNoEntry: false });
  return Boolean(stat?.isFile() && stat.mode & 0o111);
};

/** Where a program is, whether it was asked for by its path or by its name. */
function placeOf(file, options) {
  const cwd = folderOf(options?.cwd);
  if (file.includes('/')) return path.resolve(cwd, file);
  for (const folder of ((options?.env ?? process.env).PATH ?? '').split(':')) {
    const full = path.resolve(cwd, folder, file);
    if (mayRun(full)) return full;
  }
  return null;
}

/** What to start instead of a script that names the runtime's shell in its first line. */
function asScript(file, args, options) {
  if (typeof file !== 'string' || !file) return null;
  let full;
  try {
    full = placeOf(file, options);
    // One that may not be run is left to fail as it always did.
    if (!full || !mayRun(full)) return null;
  } catch {
    return null;
  }
  const head = startOf(full, 128);
  const found = SCRIPT.exec(head);
  if (!found) return null;
  const flag = found[2]?.trim();
  return { file: path.join(bin, found[1]), args: [...(flag ? [flag] : []), file.includes('/') ? file : full, ...args] };
}

/**
 * The file, arguments and options of `spawn` and `execFile`, as they are to be used.
 * @param {unknown[]} rest what followed the file: arguments and options, both of which may be left out
 */
function redirect(file, rest) {
  let [args, options] = rest;
  if (!Array.isArray(args)) {
    if (args !== null && typeof args === 'object') options = args;
    args = [];
  }
  if (options?.shell) {
    options = { ...options, shell: options.shell === true ? path.join(bin, 'sh') : ours(options.shell) };
    return [file, args, options];
  }
  if (isBroughtRg(file, options?.cwd)) return [path.join(bin, 'rg'), args, options];
  const script = asScript(file, args, options);
  if (script) return [script.file, script.args, options];
  return [ours(file), args, options];
}

/** `exec` and `execSync` always use a shell. */
const withShell = (options) => ({ ...options, shell: typeof options?.shell === 'string' ? ours(options.shell) : path.join(bin, 'sh') });

/** `util.promisify` of `exec` and `execFile` gives `{ stdout, stderr }`, and has to go on doing so. */
function promising(run) {
  run[util.promisify.custom] = (...args) => {
    let child;
    const promise = new Promise((resolve, reject) => {
      child = run(...args, (error, stdout, stderr) => {
        if (error) reject(Object.assign(error, { stdout, stderr }));
        else resolve({ stdout, stderr });
      });
    });
    promise.child = child;
    return promise;
  };
  return run;
}

/** Whether this is Harbour OS's runtime and not another computer: see lib/here.js. */
const inTab = process.env.HARBOUR_IN_TAB ? process.env.HARBOUR_IN_TAB === '1' : __filename.startsWith('/home/me/.harbour-os/');
/** Files as input and output, further down. On other computers there is nothing to do. */
const files = inTab ? filesForChildren() : null;

const { spawn, spawnSync, exec, execSync, execFile, execFileSync } = childProcess;

childProcess.spawn = function harbourSpawn(file, ...rest) {
  const [command, args, options] = redirect(file, rest);
  return spawn.call(this, ...(files?.detached(command, args, options) ?? [command, args, options]));
};

childProcess.spawnSync = function harbourSpawnSync(file, ...rest) {
  const [command, args, options] = redirect(file, rest);
  return files?.sync(command, args, options) ?? spawnSync.call(this, command, args, options);
};

childProcess.execFileSync = function harbourExecFileSync(file, ...rest) {
  const [command, args, options] = redirect(file, rest);
  const result = files?.sync(command, args, options);
  return result ? outputOf(result, [file, ...args].join(' ')) : execFileSync.call(this, command, args, options);
};

childProcess.execFile = promising(function harbourExecFile(file, ...rest) {
  const callback = typeof rest.at(-1) === 'function' ? rest.pop() : undefined;
  return execFile.call(this, ...redirect(file, rest), callback);
});

childProcess.exec = promising(function harbourExec(command, options, callback) {
  if (typeof options === 'function') return exec.call(this, command, withShell(), options);
  return exec.call(this, command, withShell(options), callback);
});

childProcess.execSync = function harbourExecSync(command, options) {
  const all = withShell(options);
  const result = files?.sync(command, [], all);
  return result ? outputOf(result, command) : execSync.call(this, command, all);
};

/** What `execSync` and `execFileSync` give back or throw. */
function outputOf(result, command) {
  if (result.error) throw Object.assign(result.error, result);
  if (result.status !== 0) {
    const said = result.stderr?.length ? `\n${result.stderr}` : '';
    throw Object.assign(new Error(`Command failed: ${command}${said}`), result);
  }
  return result.stdout;
}

function filesForChildren() {
  /** The path of every file this program has open, by its number. */
  const opened = new Map();
  const { openSync, open, closeSync, close } = fs;
  const { open: openPromise } = fs.promises;
  const remember = (fd, file) => {
    try {
      opened.set(fd, path.resolve(file instanceof URL ? fileURLToPath(file) : String(file)));
    } catch { /* not a path */ }
  };
  fs.openSync = function harbourOpenSync(file, ...rest) {
    const fd = openSync.call(this, file, ...rest);
    remember(fd, file);
    return fd;
  };
  fs.open = function harbourOpen(file, ...rest) {
    const done = rest.at(-1);
    if (typeof done === 'function') {
      rest[rest.length - 1] = (error, fd) => {
        if (!error) remember(fd, file);
        done(error, fd);
      };
    }
    return open.call(this, file, ...rest);
  };
  fs.promises.open = async function harbourOpenPromise(file, ...rest) {
    const handle = await openPromise.call(this, file, ...rest);
    const { fd } = handle;
    remember(fd, file);
    handle.once('close', () => opened.delete(fd));
    return handle;
  };
  fs.closeSync = function harbourCloseSync(fd) {
    opened.delete(fd);
    return closeSync.call(this, fd);
  };
  fs.close = function harbourClose(fd, ...rest) {
    opened.delete(fd);
    return close.call(this, fd, ...rest);
  };

  /** Which of a child's first three are files, and what it gets instead. Null if none is. */
  function swap(stdio) {
    if (!Array.isArray(stdio)) return null;
    const found = [];
    const instead = stdio.map((one, number) => {
      const file = number < 3 ? opened.get(typeof one === 'number' ? one : one?.fd) : undefined;
      if (!file) return one;
      if (file === '/dev/null') return 'ignore';
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      // A device without an end can't be copied ahead of its reader.
      if (!stat?.isFile()) return one;
      found.push({ number, file });
      return 'pipe';
    });
    return instead.some((one, number) => one !== stdio[number]) ? { stdio: instead, found } : null;
  }

  const add = (fd, bytes) => {
    for (let at = 0; at < bytes.length;) at += fs.writeSync(fd, bytes, at);
  };

  /** `spawnSync` with files. Undefined if there are none, and then the ordinary one will do. */
  function sync(command, args, options) {
    const swapped = swap(options?.stdio);
    if (!swapped) return undefined;
    const { encoding } = options;
    const all = { ...options, stdio: swapped.stdio, encoding: 'buffer' };
    const outputs = swapped.found.filter(({ number }) => number > 0);
    const shown = [1, 2].filter((number) => options.stdio !== 'inherit' && [undefined, null, 'pipe'].includes(options.stdio[number]));
    // The limit is for what the caller holds in memory, and a file has none.
    if (outputs.length && !shown.length) all.maxBuffer = Infinity;
    const input = swapped.found.find(({ number }) => number === 0);
    if (input) all.input = fs.readFileSync(input.file);
    const result = spawnSync.call(childProcess, command, args, all);
    for (const { number, file } of outputs) {
      if (result.output?.[number]?.length) fs.appendFileSync(file, result.output[number]);
      if (result.output) result.output[number] = null;
    }
    if (encoding && encoding !== 'buffer' && result.output) {
      result.output = result.output.map((one) => (Buffer.isBuffer(one) ? one.toString(encoding) : one));
    }
    result.stdout = result.output?.[1] ?? null;
    result.stderr = result.output?.[2] ?? null;
    return result;
  }

  /** Starts a child, with `start`, and copies between its pipes and the files. */
  function begin(child, options, start) {
    const swapped = swap(options?.stdio);
    if (!swapped) return start(options);
    // Opened here, because the caller usually closes its own at once.
    const copies = swapped.found.map(({ number, file }) => ({ number, fd: openSync(file, number ? 'a' : 'r') }));
    const started = start({ ...options, stdio: swapped.stdio });
    let open = 0;
    let last = 0;
    let exit = null;
    let released = false;
    let closed = false;
    let free = false;
    let timer;
    const { emit, ref, unref } = child;
    const pipes = [];

    const release = () => {
      if (released || !exit) return;
      released = true;
      clearInterval(timer);
      for (const pipe of pipes) pipe.unref?.();
      emit.call(child, 'exit', ...exit);
      finish();
    };
    /** `close` comes when the pipes that the caller can see have ended too. */
    const finish = () => {
      if (closed || !released || child.stdio.some((one) => one && !one.destroyed)) return;
      closed = true;
      process.nextTick(() => emit.call(child, 'close', ...exit));
    };
    child.emit = function harbourChildEmit(name, ...rest) {
      if (name === 'exit') {
        exit = rest;
        for (const pipe of pipes) if (pipe.harbourInput) pipe.destroy();
        if (!open) release();
        else {
          // Something it left running can hold the pipe for ever. A second of silence is taken for the end.
          last = Date.now();
          timer = setInterval(() => { if (Date.now() - last > 1000) release(); }, 100);
          if (free) timer.unref();
        }
        return true;
      }
      if (name === 'close') {
        release();
        if (closed) return true;
        closed = true;
      }
      return emit.call(this, name, ...rest);
    };
    // A parent that doesn't wait for its child isn't held back by the copying either.
    child.unref = function harbourUnref() {
      free = true;
      for (const pipe of pipes) pipe.unref?.();
      timer?.unref();
      return unref.call(this);
    };
    child.ref = function harbourRef() {
      free = false;
      if (!released) for (const pipe of pipes) pipe.ref?.();
      timer?.ref();
      return ref.call(this);
    };

    for (const { number, fd } of copies) {
      const pipe = child.stdio?.[number];
      if (!pipe) {
        if (fd !== null) closeSync(fd);
        continue;
      }
      child.stdio[number] = null;
      child[['stdin', 'stdout', 'stderr'][number]] = null;
      pipes.push(pipe);
      pipe.on('error', () => {});
      if (number === 0) {
        pipe.harbourInput = true;
        const from = fs.createReadStream(null, { fd });
        from.on('error', () => pipe.destroy());
        pipe.on('close', () => from.destroy());
        from.pipe(pipe);
        continue;
      }
      open += 1;
      pipe.on('data', (bytes) => {
        last = Date.now();
        try {
          add(fd, bytes);
        } catch (error) {
          process.stderr.write(`harbour: what a program printed could not be added to its file: ${error.message}\n`);
          pipe.destroy();
        }
      });
      pipe.on('close', () => {
        if (fd !== null) closeSync(fd);
        open -= 1;
        if (!open) release();
      });
    }
    for (const pipe of child.stdio ?? []) pipe?.on?.('close', finish);
    return started;
  }

  /** What to start instead of a `detached` child with files, which may outlive this program. Null for any other. */
  function detached(command, args, options) {
    if (!options?.detached || options.stdio?.length > 3) return null;
    const swapped = swap(options.stdio);
    if (!swapped?.found.some(({ number }) => number > 0)) return null;
    // One that is missing has to fail here, as it always did.
    if (!options.shell && !placeOf(command, options)) return null;
    const { shell, argv0, env = process.env } = options;
    const what = { command, args, files: swapped.found, options: { shell, argv0 } };
    const stdio = swapped.stdio.map((one, number) => (swapped.found.some((file) => file.number === number) ? 'ignore' : one));
    return [process.execPath, [path.join(__dirname, 'print-to-file.cjs')], {
      ...options, shell: false, argv0: undefined, stdio, env: { ...env, HARBOUR_DETACHED: encodeURIComponent(JSON.stringify(what)) },
    }];
  }

  return { sync, begin, detached };
}

/**
 * What never answers a web page: hosts, and which of their paths. The runtime leads what goes to the relay's hosts through it. Where
 * the relay doesn't go, it is tried all the same, because a service may change its mind, and an error gets our words.
 */
const REFUSED = { 'platform.claude.com': /^/, 'api.anthropic.com': /^\/api\/oauth\// };
function inWords(host, where, error) {
  if (!Object.hasOwn(REFUSED, host) || !REFUSED[host].test(where)) return null;
  let hosts = [];
  try { ({ hosts } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'relay.json'), 'utf8'))); } catch { /* it hasn't been written yet */ }
  if (hosts.includes(host)) return null;
  const why = hosts.length ? 'the relay of this Harbour OS doesn\u2019t go there' : 'this Harbour OS has no relay';
  return Object.assign(new Error(`${host}: It doesn\u2019t answer programs in a web page, and ${why}.`), { code: 'ERR_HARBOUR_RELAY', cause: error });
}
{
  const https = require('node:https');
  const { request } = https;
  https.request = function harbourRequest(...args) {
    const asked = request.apply(this, args);
    const { emit } = asked;
    asked.emit = function harbourEmit(name, ...rest) {
      if (name === 'error') rest[0] = inWords(asked.host, asked.path, rest[0]) ?? rest[0];
      return emit.call(this, name, ...rest);
    };
    return asked;
  };
  https.get = function harbourGet(...args) {
    const asked = https.request(...args);
    asked.end();
    return asked;
  };
  const { fetch } = globalThis;
  if (fetch) globalThis.fetch = async function harbourFetch(input, init) {
    try { return await fetch.call(this, input, init); } catch (error) {
      let url;
      try { url = new URL(input instanceof Request ? input.url : input); } catch { throw error; }
      const cause = error instanceof TypeError && inWords(url.hostname, url.pathname, error.cause);
      throw cause ? new TypeError('fetch failed', { cause }) : error;
    }
  };
}

syncBuiltinESMExports();

if (files) {
  const { spawn: begin } = childProcess.ChildProcess.prototype;
  childProcess.ChildProcess.prototype.spawn = function harbourBegin(options) {
    return files.begin(this, options, (changed) => begin.call(this, changed));
  };
}
