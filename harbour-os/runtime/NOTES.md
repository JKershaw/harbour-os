Start: NODE_PATH=/opt/node22/lib/node_modules node test/meets.browser.js
Packs: through-a-relay, plain-javascript, plain-words

# Notes on Runtime

Harbour OS on [Node in a tab](../../node-in-a-tab/NOTES.md) instead of WebContainers. Built from `harbour-os/runtime.md`, `parts.md` and `commands/desktop.md`.

- `index.js`: the calls. Almost all of them are handed on. What is ours: listeners and scripts that count before `start` and after a restart, what every program gets, what `ended` waits for, and what Node in a tab is given for the relay.
- `commands.js`: what every program gets once the commands are there.
- `older.js`: brings back what was saved while WebContainers were the runtime.
- `node-in-a-tab/`: the built Node in a tab. `node runtime/bring.js [FOLDER]` fetches it from where it was built, by itself from `../node-in-a-tab`. Nothing in it is changed here.
- `node runtime/test/meets.browser.js`: what Runtime gives Node in a tab and hands on from it, in a real browser with an engine that only writes down what it gets. It needs no build. `ENGINE=old` is one without `onNoAnswer`. Without Playwright or its Chromium, the same checks run in plain Node 22.15 or newer (`test/without-browser.cjs`), and the first line says so. That happened on 27 December 2026, when it was started where Playwright wasn't found. Such a run says nothing about a browser.
- On 29 December 2026 `meets.browser.js` ran in plain Node only (no Playwright), and with it a walk through Starting's `sequence.js` with its stand-in engine. The `NODE_PATH` in the first line isn't on every computer.
- **Not run since `save` took `without`, and then `apart`, and `restore` one thing** (28 December 2026): everything that needs Node in a tab, a browser or Playwright, which weren't there. That is `runtime.browser.js`, whose lines about `save` are now for `apart` and have never run, and `memory.cjs`, `github.cjs` and `test/claude/`. What this says below about them is from before.
- **Look at this first:** whether the commit in `version.json` knows `save({ apart })`, `restore({ pieces, apart, without })`, `figures()`, and `pid` on what `run` gives. If not, name one that does. Until then `save` with folders apart fails with `ENOTSUP` and `figures()` with `ENOSYS`.
- `node runtime/test/bring.mjs`: `bring.js` with a stand-in for GitHub and a made-up project.
- `start` gives up after 30 seconds, for a stop that is still going, the files and the engine's start together. A missing exit code comes out as 1. Neither was tried with Node in a tab.
- There is one engine at a time: `start` and `stop` take turns. A `stop` that hangs holds up the next `start` for 10 seconds at most.
- A name in `apart` that the engine gives no entry for is looked at: with `files.list`, and if something is there, with a small program that runs `lstat` and `realpath`, because `list` calls a link to a folder a folder.
- `node runtime/test/runtime.browser.js`: every line of runtime.md, in a real browser, after `npm run build`. Ten seconds. It needs Playwright. `test/desk.cjs` opens the whole desktop, for trying it by hand or in a script.
- `node runtime/test/memory.cjs`: a program uses up the memory of all, and the desktop goes on. `node runtime/test/github.cjs`: `git` and the Store with a stand-in for GitHub's API.
- `test/real-server.js`, `test/with-runtime.js`: for the tests of the other parts, our real server and the real runtime. They need `npm run build`. Both have a small stand-in for Permissions' `sites`, which lets through what the server's relay names.
- `test/claude/`: a piece of work with Claude Code. `conversation.cjs OUT` does it in a window here, `conversation.cjs OUT real` with the real Node of this computer, `compare.cjs OUT` says where the screens differ, and `webcontainers.cjs` measures the same package in WebContainers. `api.cjs` is the stand-in for Anthropic's service, and `talk.cjs` what it says.

## The sites, and requests with no answer

What Node in a tab does is in its own pages, `calls.md` and `network.md`, at the commit in `version.json`:

| What Runtime gives or takes | What it is |
| --- | --- |
| `relay.hosts`, `relay.module` | The list may be empty |
| `relay.refused({ host, program })` | Permissions' `may`. `program` is what `run` returned there, and Permissions wants the `id` of its record, so `run` takes that along as `record` and `index.js` remembers which is which |
| `relay.answer(question)` | Permissions' `word`. A module asks one thing, so Starting's `connect` asks `{ host, old }`. An error keeps its `code`, `ERR_HARBOUR_SITE`, on the way to the worker |
| `onNoAnswer(fn)` | `fn({ host, program, why })` |

What other parts have to bring:

- **Permissions** needs `sites` as parts.md has it. Without it there is no relay at all, so neither signing in to Claude Code nor `git push` works.
- **Programs**, as it is in `parts/`, gives `record` to `run` and listens to `onNoAnswer`.

## What Starting does for it

All of this is needed. `build.js` and `server.js` in the Starting that is in `parts/` have it (read on 28 December 2026, not run).

- **`build.js`** copies `runtime/node-in-a-tab` to `dist/node-in-a-tab`, and leaves addresses that begin with `/node-in-a-tab/` to the browser, because the runtime loads itself from there when it starts.
- **`server.js`** gives two files at the addresses of ports, which are `NUMBER--NAME.` and then `localhost` or a domain: `/node-in-a-tab.sw.js` is the service worker, and every other path the small page. Both with the two headers that everything has, and `Cross-Origin-Resource-Policy: cross-origin`.
- **`GET /node-in-a-tab/pages.json`** gives `{ pages }`: the domain in the environment variable `PAGES`, such as `*.example.net`, or `null`. On `localhost` it isn't needed. Hosted without it, everything but the pages of programs works, and the runtime says so while it starts. That domain has to lead to the same server, over HTTPS. This was tried with `curl`, and never with a real domain.
- The page of Starting says "It has no service worker". That stays true of Harbour OS's own address. Those of the ports have one each.

## Decided

- **What is said while it starts** is "Getting ready", and then the engine's own sentence for each step, as runtime.md has it. Starting shows them below the ship and in `status`. The sentences of the real engine weren't seen here.
- **A second `start`** while one is under way or done is that one, and hears its sentences. For another name it fails with `EBUSY`. A `stop` while it is starting waits for it, and shuts it down.
- **A file or a link in `apart`**, or a path through a link, fails the whole save with `EINVAL`. So Files must not name one, such as a `node_modules` that is a link.
- **When memory is used up.** Files: writing fails with `ENOSPC` at 2 GB, and all goes on, also saving. Buffers: an error, as in Node. JavaScript's own memory, at about 3.5 GB: the browser ends the process of all programs. That one is no longer the desktop's, so Programs says after 6 seconds that the runtime has probably run out of memory, with **Restart**, and half a second after that everything saved is back. This is what programs.md, "When everything dies", asks for. Node-RED was installed in 40 seconds and took 870 MB at most.
- **`save({ apart })`**: Node in a tab is given the names below the home folder. A folder that isn't below it, the home folder itself, a name with `.` or `..`, and one in `.harbour-os` are `EINVAL`. `restore` always gives the engine one thing, `{ pieces, apart, without }`, also for a list that was saved earlier and for what `older.js` makes; `apart` is then empty. That the engine takes and gives these in the form of runtime.md is assumed, not seen.
- **`pid`** is the engine's own, because `run` gives back the engine's object. That it is the number in `figures()` is for the engine.
- **`figures()`** is the engine's own, with `null` for `memory` and `most` if it says nothing.
- **`ended` of a program that leaves a server behind** comes when that has ended, too, if the program itself ended with 0. things.md says that a program is "one run of an app, together with anything that run starts by itself". Canon needs it: its command starts a server that is `detached`, and is done. Without this its window says "Finished" and the page is never seen.
- **Files in `/tmp` for stopping** (`/tmp/.harbour-stop-PID`) aren't written. They are for programs that can't hear a signal while they print. Here a program without a handler ends at once, busy or not. With one it is as on Linux, and `force` ends it.
- **A page's rule about scripts** doesn't get `'self'` and `'unsafe-eval'`, as programs.md says. Our scripts are let in by a word that is made anew for each answer, so the page stays more careful than that.
- **`process.versions.webcontainer`** isn't set. So what the commands do only for WebContainers stays off.

## Seen by others, and for Node in a tab to mend

Seen on the real engine by those who tried this (29 December 2026), and not again here, because the engine wasn't here. All of it comes about inside Node in a tab, which Runtime only hands on from. Nothing was changed for it here.

- **A port that answers 426 after more than about 2 seconds** is told as open. It should wait for the answer before it tells of a port, or tell of it as closed once the 426 has come.
- **A page sent with `Content-Encoding: gzip` or `deflate`** tells of no errors and gets no added script (nor with `br`). It should unpack the page before it puts its own scripts in.
- **Errors in a Web Worker or a `srcdoc` frame, and a failed `console.assert`,** aren't told, or come with `where` cut to `ttp://…` and no file. With `require-trusted-types-for 'script'` its own `TypeError` is told as the page's, and no script runs. It should listen in workers and such frames, cut `where` properly, and use a Trusted Types policy of its own.
- **`application/xhtml+xml` pages** are destroyed by the script that is put in, **UTF-16 pages** run none, and **without a charset** non-ASCII in an added script arrives garbled. It should put in a script that is well-formed XML there, write in the page's encoding, and keep its scripts ASCII or name their charset.
- **`save({ apart: [a, a/b] })`** gives no entry for `a/b`, whose files are in `a`'s pieces. It should give one entry for each, and leave `a/b` out of `a`'s.
- **`save({ apart })` after a plain `save()`** gives a few small pieces anew although nothing changed. It should remember the pieces of each way of saving, or at least of those that are apart.
- **`figures()`** has to give `folder` for each process. Runtime hands on what it says. Only the engine knows it for what a program starts by itself.

## What in other parts only fits WebContainers

- **`files`**, if it was made before `apart`: `save` gives `{ pieces, apart }` now and no longer takes `without`. Files wasn't here to look at.
- **`programs`** as it is in `parts/` has no `figures()` of its own yet. parts.md wants one that says for each process which record it belongs to; `pid` on what `run` gives is what it can start from.
- **`apps/facts.js`** lets `esbuild` through although it is a native program, because the runtime puts another in its place.
- **The commands** still have what they do only where `process.versions.webcontainer` is set, about 40 places in `commands/bash`, `commands/lib` and `commands/small`. It is never used here and can go.

## Claude Code

It was tried from its installation to `--continue` in a new tab, in 28 steps, and shows what it shows on a computer: the comparison finds nothing but times, numbers and tips. It reads, asks before it runs something, runs `npm test`, starts a server whose page gets its window, changes files, is stopped with Escape, takes a paste of 1,000 lines, starts a second agent, and ends.

- Measured on 24 December 2026, on the same computer: from Enter to its first question 5.6 s the first time in a tab, and 1.5 to 2 s after that. In WebContainers it took 10.6 s each time, and 1 s with the real Node.
- **Never tried: the real service, a real key, `/login`, an MCP server, and what a real model would think of.** The stand-in checks the key, the version, the header with which Anthropic lets web pages in, and that every call of a tool has its result.
- `curl` isn't there, and a model will try it. It gets 127 and goes on with `node -e "fetch(…)"`.
- It says that it has moved to a native installer, and at the start that it couldn't get Anthropic's list of plugins. The second is the same on a computer without a network.
- Every program here gets a free port in `PORT`. A server that reads it isn't on the port that its page or its code names, and Claude Code may ask the wrong one.
- To try it with the stand-in, `ANTHROPIC_BASE_URL` has to be a name other than `localhost`, because that is the tab's own.

## Doesn't work, or not tried

- **`git push`** to GitHub works through the relay, and so do `git clone` and `git fetch`, with the whole history: a project of 4,235 files takes 7.5 seconds. Without `github.com` in `RELAY`, a public project comes file by file, which took 28 to 50 seconds for the same one, and nothing can be sent.
- **A clone has the newest commit only**, of the main branch. It says how to get the others. `git clone --depth 20` gets more. Without a token GitHub answers 60 times in an hour, and a clone takes 3 of them.
- **GitHub's real API** was tried with `git clone`, `fetch` and `pull` of a public project. A stand-in answered for a private project with a token and for installing from GitHub, and both work with it. Connecting an account wasn't tried: it needs GitHub's own page.
- **Work that was saved with WebContainers** is brought back: contents, marks, links, empty folders, and what was changed last. It was tried with a workspace made in the version that was live, several pieces of it and a patch on top, and back again (`docs/workshop/journey.cjs`). `older.js` says what the form is.
- **`python3`** is there: 3.13, with its library, for programs, pipes and files. It starts no other programs, and has no threads, no network, no `sqlite3` and no pip.
- **One program that fills JavaScript's memory takes all others along.** On a computer it would end alone. A web page isn't told how much its workers use.
- The tests of the Assistant, of the way in for an AI outside, of Controls and of the desktop ran on this runtime, before `save` took `without`, and passed, and a phone was tried as Playwright makes one. A real phone, Edge and a real small AI weren't here.

## 30 December 2026: a line that has ended

- `run` also gives `itself`, kept when the program’s own process has ended. `ended` goes on waiting for a server that it left behind.
- `onStage` says "Getting ready" and none of the engine’s own sentences, such as "Loading Node’s library.", which the last build let through.
