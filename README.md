<p align="center">
  <img src="harbour-os/starting/icons/icon-192.png" alt="" width="96">
</p>

# Harbour OS

A computer in a browser tab. It has a desktop, files, a terminal, a store and real Node programs, and an AI can use it as well as you can. You can try it at **[os.harbour.cat](https://os.harbour.cat)**, without an account. What you do there stays in your browser.

It is an experiment by one person and AIs of one family, and a few weeks old. Don't keep the only copy of anything in it.

## How it is made

It is written down in plain English first, in [`canon/`](canon/harbour-os.md), and AIs build the software from those pages with [Canon](https://github.com/JKershaw/canon). To change what it does, one changes a page, and the part it belongs to is brought in line with it. So the pages are as much the source as the code is.

| Path | What it is |
|---|---|
| [`canon/harbour-os.md`](canon/harbour-os.md) | The description. Start here |
| [`canon/versions.md`](canon/versions.md) | What each version brought |
| [`harbour-os/`](harbour-os/) | The software. Each folder is one [part](canon/parts.md), and its `NOTES.md` says what its builder decided and what doesn't work yet |
| `.canon/` | What is known about it: which lines are true, who tried them, and what each build did |

Programs run in [Node in a tab](https://github.com/JKershaw/node-in-a-tab), a project of its own.

## Run it yourself

You need [Node](https://nodejs.org) 22 or later.

```bash
cd harbour-os
npm install && npm run build
node server.js
```

Then open http://localhost:3000. Anywhere but on `localhost` it has to be served over HTTPS, and the pages of programs need a domain of their own. [Hosting](canon/harbour-os/starting/hosting.md) says how, and [the relay](canon/harbour-os/starting/relay.md) what lets Claude Code sign in. The relay is off until you switch it on.

```bash
npm test
```

## This repository

We work on Harbour OS somewhere else, and every version comes here as one commit. Our plans, what it cost and the tests that no builder may see aren't here. If something doesn't work, open an issue.

Licence: [AGPL-3.0](LICENSE). Doom's engine, which the Store can install, is under the GPL-2.0 and is fetched from npm.
