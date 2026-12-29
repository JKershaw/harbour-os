# Shell commands

How to get the commands in [Commands](../harbour-os/commands.md) without writing all of them. Measured on 22 December 2026 inside WebContainers.

## bash

The `just-bash` library (3.6.5, Apache-2.0) is a `bash` written in JavaScript: loops, functions, `$( )`, `$(( ))`, `[ ]`, here-documents and `2>`, with about 70 commands built in. Use its commands and not its shell:

- **Its shell** gives output only when everything has ended, runs the parts of a pipe one after another, and has no `&`. So `cd app && npm run dev` shows nothing. Write the shell itself: about 2,000 lines, and it starts in 0.5 to 0.8 seconds inside WebContainers.
- **Some of its commands** answer wrongly without saying so. `sort` puts `Date` after `banana`, `sed -i.bak` makes no copy, `wc` and `uniq -c` have other widths, `ls -l` hides links, and `cut` and `od` miss options. Compare each one with the original before using it.
- Inside a script its good ones are used, because they start no program. Outside, the separate commands are.

If its shell is used all the same:

- It needs the option `defenseInDepth: false`. With its guard on, every command fails inside WebContainers.
- Give it a `MountableFs` with an `InMemoryFs` as its base and a `ReadWriteFs` for each of `/home` and `/tmp`. Without that base it doesn't find its own commands.
- It doesn't know `node`, `npm`, `npx` or `git`. Add them with `defineCommand`, starting the real program and handing over the folder, the environment and the input. The same goes for anything else on `PATH`.
- It gives back a command's output when the command has ended, and not while it runs. So when a line is only one real program, with nothing around it, start that program directly with the terminal passed on. `bash -c "npm run dev"` has to show its output as it comes.
- Packed with esbuild in pieces, it reads 750 KB at each start and takes about 1.3 seconds, where `node` alone takes 0.35.
- The shell people type into stays the runtime's own. `bash`, `sh` and scripts use this one.

## Who gets which shell

The runtime has a shell of its own, `jsh`, and gives it to some callers whatever `PATH` says. Tried in December 2026 with ours first in `PATH`:

| Asked for by | Gets |
| --- | --- |
| Typing `bash` or `sh`, `npm run`, `#!/usr/bin/env bash`, or `spawn('bash')` from a Node program | ours |
| `wc.spawn('bash')` from the page | `jsh`. Give the full path of ours |
| `/bin/sh` or `/bin/bash` from a Node program, which includes `exec`, `execSync` and `shell: true` | `jsh` |
| A script that starts with `#!/bin/bash` or `#!/bin/sh`, started by its path | `jsh`. `bash script.sh` gets ours |

- `/bin` can't be written to. What works is a small file loaded into every Node program with `NODE_OPTIONS=--require FILE`, which changes `spawn`, `spawnSync`, `exec` and `execSync` of `child_process` so that those two paths and `shell: true` lead to ours, and then calls `module.syncBuiltinESMExports()`. It added about 0.1 seconds to a start on a busy computer. Set `SHELL` to ours as well.
- A program started through our `bash` has the real terminal, can be typed into, gives its own exit code and ends when `bash` is stopped.
- Putting 2.3 MB of commands in place took about a second at each start: 0.8 to mount and 0.3 to make them runnable.

## git

The `isomorphic-git` library (1.45, MIT) with `isomorphic-git/http/node`. Cloning a small project from GitHub took 0.7 seconds, through a server of StackBlitz, as [WebContainers](webcontainers.md) says. `add`, `commit`, `log` and `status` work. It prints nothing of its own, and programs read what git prints. So let it talk to servers, and write the status, the differences, the merging and all output separately. Choose the lines of a difference by git's own method, or patches won't be the same.

## The others

`grep`, `find`, `sed`, `ls` and the rest are started often, so a second each is too much. Each is one small file that loads nothing else but Node's own modules, and starts in about 0.4 seconds.

## Testing them

The best judge is the real thing. Run the same line with the real command and with ours, on copies of the same files, and compare the output, the exit code and the files left behind. For git, let the real git look at both projects afterwards. More than 1,800 such comparisons were made in December 2026, in under a minute for each part. A test that hands odd files to commands, such as `/dev/null`, can destroy them when it runs as root.
