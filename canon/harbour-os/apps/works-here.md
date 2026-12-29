# What works here

What is as on any computer, what isn't, and which real programs we have tried. For people, for AIs, and for whoever builds software that is to run here. The Store has it as a page. The server gives it as plain HTML at `/works-here`, where `/llms.txt` leads, so it can be read before anything is installed.

The aim isn't to be complete. It is to know, and to say it early.

## As on any computer

- Programs written for Node run, with real processes, pipes, signals and exit codes. Node says that this is `linux` on `x64`, because many packages need to hear that.
- npm installs from the registry. `git`, `bash`, `grep`, `curl` and [the others](../commands.md) are there.
- A server on a port has its page in a window, and other programs here reach it at `http://localhost:PORT`.
- A program can start others, have them each [in a window](../programs/opens-another.md), and go on for as long as the tab is open.

## Not as on other computers

- **Machine code** doesn't run: programs for one kind of computer, and `.node` files. Where a tool has a version for the browser as well, that one is used without anybody asking for it.
- **`localhost`** in the browser's address field is the person's own device and not this one. A link to `localhost` in a terminal opens the window here.
- **Coming back from a sign-in** goes [another way](../programs/signing-in.md), with a code or an address to paste.
- **Sites that refuse web pages** are reached [through our server](../settings/sites.md), or not at all.
- **A window that a page wants to open** is a new browser tab if it leads away, and stays here if it is a port of this computer, [in the same window](../programs.md#whose-page-is-it) if it is the same program's.
- **Downloads** go [the way that is said here](handing-out.md).
- **When the tab closes** every program ends, and nothing runs meanwhile. With the next visit apps and servers [come back](../files.md#coming-back). What was typed in Terminal doesn't, and neither do jobs that a program opened.
- There are no other users, no Docker, no raw connections to the internet, and no port that somebody outside could reach.

## What has been tried

- `apps/tried.json` holds it: `[{ name, source, version, when, runtime, starts, does, signs_in, returns, why, instead, by_hand }]`. `starts`, `does`, `signs_in` and `returns` are `true`, `false` or `null` for not tried: it starts, it does its job, one can sign in, and it comes back after a reload. `why` is one sentence, and `instead` what to use here in its place. This is firm.
- `node apps/try.js` writes it, by installing each in a fresh Harbour OS in a browser and using it. So nothing in it is assumed. What needs an account, or a small project and a line of its own to show what it can do, as Prettier does, is tried by hand, and `by_hand` says on which day.
- It is run again whenever the [runtime](../runtime.md) is another one, and says in one sentence which entries turned.
- It holds every app on [our own list](list.md), and these besides: the newest Claude Code, Codex, Gemini CLI, Playwright, Vite with React, Next.js, Astro, TypeScript, `tsx`, esbuild, webpack, Vitest, Jest, ESLint, Prettier, Express, Fastify, SQLite, PGlite, Prisma, Python and Docker.
- The page shows it as a table, with a tick, a cross or "not tried", and never a tick for something that was only read about.

## What can't run here

- The page says what would do instead: an older version, a tool of another kind, or a computer that can.
- If the person has a computer connected to [Harbour](list.md), a job for it can be given there from here. The page says how, in three sentences, and that nothing is sent without them.
