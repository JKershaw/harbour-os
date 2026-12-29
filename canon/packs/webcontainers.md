# WebContainers

Runs real Node inside a browser tab, using the `@webcontainer/api` package. It is a flavour of [Runtime](../harbour-os/runtime.md).

Everything here was measured on 22 December 2026 in Chrome with version 1.6.1, unless it says otherwise. Measure again after every upgrade. Version 1.6.4 is out, and nobody has measured it.

## Starting

- `WebContainer.boot({ coep: 'credentialless', workdirName: 'me' })` makes `/home/me` the home folder. It takes 2 to 3 seconds. The page needs both headers from [Starting up](../harbour-os/starting.md).
- Without `workdirName`, the folder gets a new random name each time and saved files come back in the wrong place.
- It downloads itself from stackblitz.com. If that is blocked it waits for ever, so set a time limit.
- Only one can run in a page. Two tabs can each have one, and they share nothing. After `teardown()`, `boot` works again in under 3 seconds, with no files.
- Node is 24. Nothing native can run, only JavaScript and WebAssembly.

## Files

- Paths in `wc.fs`, `mount`, `export` and `spawn`'s `cwd` start from the home folder: `notes.txt`, not `/home/me/notes.txt`. Programs use full paths. The page can't reach anything outside the home folder.
- A file written with `wc.fs.writeFile` or `mount` is seen at once by programs that are already running, by `ls` and by `PATH`. There is no need for a helper program that writes files.
- `wc.fs` has only `readFile`, `writeFile`, `readdir`, `mkdir`, `rename`, `rm` and `watch`. Nothing gives a file's size or date. When a call fails, the error has no `code`, but its message starts with one, such as `ENOENT:`.
- `readFile` on a folder doesn't fail. It gives nothing.
- `writeFile` fails if the folder is missing. `mount` makes folders, and merges with what is there.
- Files made this way can't be run until `chmod +x` has been done inside.
- `wc.fs.watch('.', { recursive: true }, fn)` reports new, changed and removed files at any depth. Now and then it misses a file made at the same moment as its folder. While npm installs a large project, it freezes the page for 16 to 56 seconds. A small Node program inside, which watches and prints what changed, doesn't. Watching a folder that doesn't exist does nothing and doesn't complain.
- Programs can write in `/home` and `/tmp`. They can't write in `/`, `/usr/local` or `/etc`, so `npm install -g` fails until `NPM_CONFIG_PREFIX` points into the home folder. Make that folder first, with `lib` and `bin` in it. If it is missing, every `npx` fails with `ENOENT`.

## Saving

- `wc.export('.', { format: 'binary' })` gives everything as one `Uint8Array`, and `wc.mount(bytes)` puts it back. A project of 66 MB with all its packages took 0.4 seconds to export, 0.3 to store in IndexedDB and 0.2 to put back.
- Store it as a `Blob`. IndexedDB refuses a single value of more than 133 MB, and one Next.js project comes to 184 MB. As a `Blob` those were stored in 0.1 seconds and read back in 0.3.
- Save every `node_modules` as a piece of its own, and only when something in it changed. `wc.export('.', { format: 'binary', excludes: ['**/node_modules/**'] })` took 5 ms for that project, where everything together took a second. `wc.export('big/node_modules', { format: 'binary' })` gives one of them, and `wc.mount(bytes, { mountPoint: 'big/node_modules' })` puts it back into a folder that is there.
- `mount` empties the array it is given. Copy it first if it is needed again.
- Links survive. The "may be run" marks don't, and then `npm run` fails with `EACCES`. Afterwards, make every file that starts with `#!` runnable. A small Node script did that for 1,700 files in under a second.

## Programs

- `wc.spawn(command, args, { cwd, env, terminal: { cols, rows } })`. The program has a real terminal: `isTTY` is true, and `resize({ cols, rows })` reaches it.
- `env` is added to the defaults. Always set `HOME` to `/home/me`, because the default is `/home`, which isn't saved.
- When `HOME` is changed, also set `NPM_CONFIG_GLOBALCONFIG` to `/home/.npmrc`. That is the runtime's own settings file, which npm and pnpm only find in the default home. Without it, `npm config get`, `npm root -g` and a few others bring down the whole tab some seconds later, because npm looks for a newer version of itself. It also makes `pnpm add esbuild` fail. With it, all of these work.
- Starting a command that doesn't exist works, prints `jsh: command not found`, and ends with 127.
- `kill()` asks (`SIGTERM`) and reaches everything the program started, except children that were started `detached`. A program such as `npm` that passes the signal on asks its child a second time. It ignores any signal name. The exit code is then 143, unless the program chose its own. A program can ignore it. To force it, run `kill -9 PID` in `jsh`, which ends it with 137.
- Normal output and errors come as one stream of text.
- Only one writer can hold `process.input`. Take it once and keep it. Enter is `\r` and Ctrl+C is `\x03`. Ctrl+D (`\x04`) leaves the shell, but doesn't end the input of a program that is reading it. Nothing does.
- Two small servers started together were both serving after 0.8 seconds, and twelve after 4.3. Starting another one was no slower with twelve running.
- A program that isn't talking to a terminal, such as one in a pipe, gets `isTTY` undefined, as usual.
- `jsh -c "ps -ef"` lists every program with its number (PID) and its parent's (PPID). It takes about a quarter of a second. Lines are cut to the width of its terminal, so give it a very wide one. It goes on listing commands that never existed, so don't match programs with numbers by counting.
- `spawn` doesn't say which number it got. The programs that `spawn` started, the `ps` itself included, are the ones whose parent is `?`, and their numbers rise in the order in which `spawn` was called. Numbers of terminals (TTY) are used again, so don't go by those.

## Pages

- `wc.on('port', (port, type, address, pid) => …)`, where `type` is `open` or `close`. The fourth value isn't in the documentation. It is the number of the process that is listening, and `ps -ef` leads from there up to the program.
- `server-ready` comes at the same moment for a new port. A server on `127.0.0.1` counts too.
- A page in a window can use shared memory only if its frame says `allow="cross-origin-isolated *"`, and its server sends both headers as well. Without the star it doesn't get it, because the frame begins at one address and ends at another. With it, even Harbour OS starts inside Harbour OS, tried on 24 December 2026.
- A frame first loads a small page of WebContainers' own and then the program's page. The frame's `load` comes one to four times for a new address, and neither that nor a quiet network means that the page is there. The script below does.
- The address works only as the address of a frame. The desktop can't `fetch` it. The same port got the same address in every run from the same desktop address, even after a restart. Don't count on that, and don't save it.
- Don't put the `credentialless` attribute on the frames. It stops them working. (Not measured again.)
- `wc.setPreviewScript(text)` puts a script into every HTML page served after that, and into nothing else. It can talk to the desktop with `postMessage`, read the page and press its buttons.
- That script is run with `eval`. A page whose `Content-Security-Policy` has a `script-src` of its own refuses it, so nothing in that page can be read. Harbour is one. What was enough there: a script in every Node program that hooks `setHeader` of Node's `http` answers and adds to `script-src` the hashes of the three scripts that the browser said it had refused, and `'unsafe-eval'`. The hashes alone weren't. They may change with the script and with the version. Only `setHeader` was tried, and not `writeHead` or a server in WebAssembly.
- A page that sends `X-Frame-Options`, `frame-ancestors` or `Cross-Origin-Resource-Policy: same-origin` isn't shown at all, and its window stays white, while `port` and `server-ready` say that all is well. Leaving all three out in the same place shows it. Whether another site could then show it too hasn't been tried.
- `WebContainer.boot({ forwardPreviewErrors: true })` and `wc.on('preview-message', fn)` tell the desktop what goes wrong inside pages. `type` is `PREVIEW_UNCAUGHT_EXCEPTION`, `PREVIEW_UNHANDLED_REJECTION` or `PREVIEW_CONSOLE_ERROR`. The first two have `message`, the third has `args`, and all have `stack`, `port`, `pathname`, `search`, `hash` and `previewId`. `console.log` isn't sent. It worked with `script-src 'self'` too. Measured on 23 December, in `tools/measure/page-errors.html`.
- `wc.on('xdg-open', …)` says when a program asks for a link to be opened.

## The shell

`jsh` is also what `sh`, `bash` and `zsh` start.

- If two lines reach it at once it runs both together, and may never answer again. Give it one line at a time, and wait for its prompt, `❯`, before the next.

- It has: pipes, `&&`, `||`, `;`, `&`, `>`, `>>`, `*`, `$NAME`, `$?`, history, Ctrl+C and a `.jshrc` file.
- It doesn't have: `if`, `for`, functions, `$( )`, `$(( ))`, `2>`, `<`, `<<` or `[`.
- It brings: `cat chmod cp curl echo env head hostname jq kill ln ls mkdir mv ps pwd python3 rm rmdir sort tail touch which xdg-open`, and `node npm npx pnpm yarn`.
- It doesn't bring: `awk basename cut date df diff dirname du file find git grep less lsof mktemp printf readlink realpath sed seq sleep stat tar tee test time tr tree uname uniq unzip wc whoami xargs`.
- `jsh -c "false"` never ends and `jsh -c "true"` is an error. With a space in front of the line, both work.
- `exit` does nothing while the shell has something running in the background. Closing it from outside works.
- It doesn't understand the marks that a terminal puts around pasted text.
- Ctrl+D doesn't end what is typed into a program, so `cat` without a file waits until Ctrl+C.
- `/dev` has `null`, `tty` and `urandom`. There is no `/dev/zero`, `/dev/stdin`, `/dev/stdout` or `/dev/stderr`, and nothing lists open files or says which program holds a port, except the `port` event.
- As in zsh, a `*` that matches nothing is an error, so `node -p 6*7` needs quotes.
- Some of what it brings is partial: `ls -1` and `head -3` don't work.

## The internet

- npm works as it is: Express, with 65 packages, takes 5 to 7 seconds. Keep npm's cache in the home folder.
- `api.github.com` answers directly. `github.com` itself refuses web pages, and what `git clone`, `fetch` and `push` need works only because the runtime sends every request for `github.com` through a server of StackBlitz, `p.stackblitz.com`. A token that `git` uses goes that way too, and so does the code of a private project. An earlier edition of this page said that nothing was in between. Seen on 23 December in the browser's own list of requests, with a made-up token.
- A child that a program started `detached` goes on when that program ends, but the page it serves has no window then, because it belongs to nobody. Whatever serves a page has to stay in front.
- `process.versions.webcontainer` is set, so a program can tell where it is.
- npm's packages come through `nr.staticblitz.com`, also StackBlitz's. Requests to `api.anthropic.com` and `openrouter.ai`, with their keys, go straight there.
- Other sites work only if they allow requests from web pages. `api.anthropic.com` does when asked with the header `anthropic-dangerous-direct-browser-access: true`. `example.com` doesn't, and the program sees "fetch failed".
- Programs reach each other at `http://localhost:PORT`.

## Trying it

- It works in Playwright's Chromium. Behind a proxy, `newContext` needs `ignoreHTTPSErrors: true`.
- Playwright's imitated dark mode turns light again when a program's page loads. Start Chromium with `--blink-settings=preferredColorScheme=0` to try the dark look.

## Memory

- Installing Node-RED, which has 100 MB of packages, took the tab to 1.8 GB for a moment. Afterwards it stayed between 1.3 and 1.6 GB, also after six more installs. A phone may not have that much. We haven't tried one.
- When there is no more, the runtime says nothing. The first large `export` or install never comes back, sometimes with `unreachable` in the browser's console, and nothing answers after that. Restart it. To try this, start Chromium after `ulimit -d 2100000`: installing Node-RED then failed every time, and on another day not at all, so try lower numbers too. A runtime that is short of memory may still list files when it can't start a program any more. So the question that shows whether it is alive is a tiny `node` program.
- npm's cache is held in memory too. Delete it after a large install.

## Not measured

- The old project's notes say: more than ten large programs at once risk running out of memory; printing raw bytes can crash a program; a pipe stops at the first zero byte; after a program has printed 100,000 lines, the next one can take more than a minute to start.
- StackBlitz asks for a licence for commercial use. Check before this is more than an experiment.

## Slow or different in Node here

- One call of `Buffer.indexOf` takes about 0.15 ms, some 700 times longer than in ordinary Node. Turn the bytes into text and search that.
- A program can't give a child an open file as its input or output. What the child prints is lost, its exit code is 0, and its input never ends. Use pipes, and copy between them. Programs that people bring do it too: Claude Code 2.1.85 gives an open file to every command it runs, and then sees no output. So whoever starts other people's programs has to turn such a file into a pipe for them. Remember the path of every file a program opens, give the child a pipe instead, add what comes out of it to the file, and hold back `exit` and `close` until it is all there. Done in `ChildProcess.prototype.spawn`, that gave Claude Code its output. Measured again on 23 December with version 1.6.1, in `tools/measure/output-to-file.html`.
- What a program writes is taken at once, however slow the reader is. A writer only hears that its reader has gone if it pauses now and then, and the programs before it in a pipe don't hear at all. `yes | base64 | head -1` ran for ever there, although it ended at once on ordinary Node. Whoever set up the pipe has to stop the ones that nobody reads any more.
- Waiting a fixed time between writes isn't enough. While a program was still starting on a slow processor, 6 MB had piled up in front of it, and the tab went down. What works on any computer: the reading program writes how much it has read into a small file, and the writer looks there and waits while more than about half a megabyte is unread. A 50 MB file then goes through a pipe nearly as quickly as before.
- A Node program that writes in a loop without a pause, such as `for (;;) process.stdout.write('y')`, hears no signal: neither Ctrl+C, nor `kill()`, nor `kill -9` ends it. A script put into every program with `NODE_OPTIONS` can look for a file that says stop, now and then as it writes.
- Each write to a pipe or a terminal is a message of its own. A loop of small writes can flood the tab until it goes down. Let such a loop rest on a timer. `setImmediate` leaves too little room.
- If a program's output is closed while it goes on writing, the timers of the program that started it stop running. Read on and throw it away until the writer has ended.

## Small surprises

Found by those who built with it, on 22 and 23 December. Each of them cost somebody time.

- A letter whose bytes arrive in two pieces is spoiled by the package on its way to the page, such as an `é` in a long output. It has to be put together before it becomes text, and the only way in is `wc._instance`, which isn't documented. Look at this first when the version changes.
- A program that is asked to stop in its very first moment never hears it. Look for it afterwards, and ask again.
- Claude Code 2.1.112 never ends here. After "No, exit", after being asked to stop and after `kill -9`, it answers no more keys and stays in `ps` until the runtime is restarted. It is the same without any script of ours in it. Why isn't known. A new one can be started beside it.
- Native programs that a package brings for each kind of computer can be missing after saving and putting back. It was seen with Claude Code's, in folders such as `x64-linux`, and why isn't known. They can't run here anyway. Ordinary files in such folders come back unharmed.
- `stat` says that every file takes one block, however large it is. So `du` has to go by the size.
- `esbuild` is swapped for another package, whose `package.json` has no `bin`, and which looks like a native one in npm's records. It works.
- `spawn` takes backslashes out of its arguments, twice over, for every program. A variable in `env` keeps them, but is cut at a new line. So hand over a longer text as a variable, URL-encoded.
- `mount` given a tree of files changes bytes beyond ASCII. The binary form, and `fs.writeFile`, keep every byte. The binary form can be made on another computer too, with `@webcontainer/snapshot`.
- `fs.access` with `X_OK` says yes to every file. Look at its `mode` instead.
- `fstat` and `readFileSync(0)` fail on a pipe. Read standard input as a stream.
- `rm` and `rmdir` on a link that is written with a `/` after it remove the folder it points at.
- Sweeping up leftover programs one after another while a save was running took the tab down with Node-RED open. Do one such thing at a time, and none during a save.
- A child that was started `detached` hears nothing when its parent is stopped, so it has to be found with `ps` and asked by itself. A program that listens with `process.once` ends when it is asked twice.
- There is nothing that makes a key pair for encrypting. A program and the page can only share a secret if the mathematics is brought along, as with X25519 written in JavaScript.
- An npm package that is only native can be told before installing: its record names a `cpu` or `os`, or it is a small starter whose optional packages each do.
- Before a new port gets a window, ask it `HEAD /` and look for 426. A server sees that as a visit.

## Seen working

Tried with `npx` in December 2026: TiddlyWiki, Node-RED, Marp, reveal-md, JSON Server, http-server and Vite each serve their page. The first start took 13 to 70 seconds, most of it downloading, on a busy computer. Vite took two minutes, because it fetches a version of itself that can run here. TypeScript 5 and 6 work, but plain `npm install typescript` now brings version 7, which can't be installed: "not found in cache". Ask for `typescript@6`. Claude Code works at 2.1.112, the last version that isn't native, and at 2.1.85, which the first Harbour OS used, with a pretend AI and a script in every program that does two things: it turns files into pipes, as above, and it answers its own native `rg`, at `vendor/ripgrep/x64-linux/rg`, with ours. By itself that `rg` ends with 0 and says nothing, so every search comes back empty. It asks for `--files --glob PATTERN --sort=modified --no-ignore --hidden`, sometimes with `--follow`, and for `--hidden --glob '!.git' --max-columns 500 -n WORDS`. The script is `tools/measure/other-programs.cjs`. With a made-up key it reaches Anthropic by itself and is told that the key is wrong. Nobody has tried it with a real one. Harbour 0.2.1 shows its page with the same script. The coding agent `@earendil-works/pi-coding-agent` starts. `@mariozechner/pi-coding-agent` and `@google/gemini-cli` stop with an error, and so does anything that brings only a native program.
