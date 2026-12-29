Start: NODE_PATH=/opt/node22/lib/node_modules node test/meets.browser.js
Packs: through-a-relay, plain-javascript, plain-words

# Notes on Runtime

Harbour OS on [Node in a tab](../../node-in-a-tab/NOTES.md) instead of WebContainers. Built from `harbour-os/runtime.md`, `parts.md` and `commands.md`, "What the desktop does for them".

- `index.js`: the calls. Almost all of them are handed on. What is ours: listeners and scripts that count before `start` and after a restart, what every program gets, what `ended` waits for, and what Node in a tab is given for the relay.
- `commands.js`: what every program gets once the commands are there.
- `older.js`: brings back what was saved while WebContainers were the runtime.
- `node-in-a-tab/`: the built Node in a tab. `node runtime/bring.js [FOLDER]` fetches it from where it was built, by itself from `../node-in-a-tab`. Nothing in it is changed here.
- `node runtime/test/meets.browser.js`: what Runtime gives Node in a tab and hands on from it, in a real browser with an engine that only writes down what it gets. It needs no build. `ENGINE=old` is one without `onNoAnswer`. Without Playwright or its Chromium, the same checks run in plain Node 22.15 or newer (`test/without-browser.cjs`), and the first line says so. That happened on 27 December 2026, when it was started where Playwright wasn't found. Such a run says nothing about a browser.
- `node runtime/test/bring.mjs`: `bring.js` with a stand-in for GitHub and a made-up project.
- `start` gives up after 29 seconds, for the files and the engine's start together. A missing exit code comes out as 1. Neither was tried with Node in a tab.
- `node runtime/test/runtime.browser.js`: every line of runtime.md, in a real browser, after `npm run build`. Ten seconds. It needs Playwright. `test/desk.cjs` opens the whole desktop, for trying it by hand or in a script.
- `node runtime/test/memory.cjs`: a program uses up the memory of all, and the desktop goes on. `node runtime/test/github.cjs`: `git` and the Store with a stand-in for GitHub's API.
- `test/real-server.js`, `test/with-runtime.js`: for the tests of the other parts, our real server and the real runtime. They need `npm run build`. Both have a small stand-in for Permissions' `sites`, which lets through what the server's relay names.
- `test/claude/`: a piece of work with Claude Code. `conversation.cjs OUT` does it in a window here, `conversation.cjs OUT real` with the real Node of this computer, `compare.cjs OUT` says where the screens differ, and `webcontainers.cjs` measures the same package in WebContainers. `api.cjs` is the stand-in for Anthropic's service, and `talk.cjs` what it says.

## The sites, and requests with no answer

runtime.md has both since 27 December 2026. **Neither was tried with Node in a tab**: it couldn't be fetched where this was made, and `version.json` still names the commit from before. So it isn't known that this commit, or any, does the following, which is what `index.js` takes for granted:

| What Runtime gives or takes | What Node in a tab has to do |
| --- | --- |
| `relay.hosts`, `relay.module` | As before. The list may be empty |
| `relay.may({ host, program })`, a promise of `true` or `false` | Call it when a program wants a site that isn't listed and refuses web pages, hold the request until then, and use the relay on `true`. `program` is what `run` returned |
| `relay.answer(old, host)`, a promise of the word | Call it before each connection with both, as Starting's `connect` asks (`ask(old, host)`), and keep no word of its own. An error keeps its `code`, `ERR_HARBOUR_SITE`, on the way to the worker |
| `onNoAnswer(fn)` | `fn({ host, program, why })`, with `why` as runtime.md has it. Without it Runtime starts all the same and tells nothing |

The names `may`, `answer(old, host)` and `onNoAnswer` are from parts.md and runtime.md, not from Node in a tab. When its commit is chosen, look at its own notes, change `index.js` if they differ, set `version.json`, and run `runtime.browser.js`, which has no line about either yet.

What other parts have to bring:

- **Permissions** needs `sites` as parts.md has it. Without it there is no relay at all, so neither signing in to Claude Code nor `git push` works.
- **Programs**, as it was here, doesn't call `onNoAnswer` yet, so there is no line in Activity.

## What Starting had to change

This can go onto the page of Starting. All of it is needed, and nothing else was changed.

- **`build.js`** copies `runtime/node-in-a-tab` to `dist/node-in-a-tab`, and leaves addresses that begin with `/node-in-a-tab/` to the browser, because the runtime loads itself from there when it starts.
- **`server.js`** gives two files at the addresses of ports, which are `NUMBER--NAME.` and then `localhost` or a domain: `/node-in-a-tab.sw.js` is the service worker, and every other path the small page. Both with the two headers that everything has, and `Cross-Origin-Resource-Policy: cross-origin`.
- **`GET /node-in-a-tab/pages.json`** gives `{ pages }`: the domain in the environment variable `PAGES`, such as `*.example.net`, or `null`. On `localhost` it isn't needed. Hosted without it, everything but the pages of programs works, and the runtime says so while it starts. That domain has to lead to the same server, over HTTPS. This was tried with `curl`, and never with a real domain.
- The page of Starting says "It has no service worker". That stays true of Harbour OS's own address. Those of the ports have one each.

## Decided

- **What is said while it starts** is "Getting ready", for each step, as starting.md has it. Node in a tab names its steps for those who build with it.
- **When memory is used up.** Files: writing fails with `ENOSPC` at 2 GB, and all goes on, also saving. Buffers: an error, as in Node. JavaScript's own memory, at about 3.5 GB: the browser ends the process of all programs. That one is no longer the desktop's, so Programs says after 6 seconds that the runtime has probably run out of memory, with **Restart**, and half a second after that everything saved is back. This is what programs.md, "When everything dies", asks for. Node-RED was installed in 40 seconds and took 870 MB at most.
- **`save`**: the page says a list of `Blob`s, and Files (`files/index.js`) still wants one `Blob`, as it was before. So `save()` gives the list, and with an argument, as Files calls it, even if that is `undefined`, the same pieces as one `Blob`. `restore` takes both. Files also asks for a quick save. Here every save is one, so it gets the same.
- **`ended` of a program that leaves a server behind** comes when that has ended, too, if the program itself ended with 0. things.md says that a program is "one run of an app, together with anything that run starts by itself". Canon needs it: its command starts a server that is `detached`, and is done. Without this its window says "Finished" and the page is never seen.
- **Files in `/tmp` for stopping** (`/tmp/.harbour-stop-PID`) aren't written. They are for programs that can't hear a signal while they print. Here a program without a handler ends at once, busy or not. With one it is as on Linux, and `force` ends it.
- **A page's rule about scripts** doesn't get `'self'` and `'unsafe-eval'`, as programs.md says. Our scripts are let in by a word that is made anew for each answer, so the page stays more careful than that.
- **`process.versions.webcontainer`** isn't set. So what the commands do only for WebContainers stays off.

## What in other parts only fits WebContainers

- **`files/index.js`, `files/pieces.js`**: want one `Blob` and take it apart again by watching how each `Blob` in the page is made. runtime.md has a list. Files could keep each piece as it is, and `pieces.js` could go. It works as it is.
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
- The tests of the Assistant, of the way in for an AI outside, of Controls and of the desktop ran on this runtime and pass, and a phone was tried as Playwright makes one. A real phone, Edge and a real small AI weren't here.
