# Commands

The small programs people, npm scripts and coding agents expect to find on any computer. The runtime brings a few. The rest are ours.

- What is needed is what real callers use, and not everything the original offers. Coding agents matter most, and for them `git`, `grep` and a proper `bash` matter most.
- The ones we need:
  - files: `basename`, `cat`, `cmp`, `df`, `diff`, `dirname`, `du`, `file`, `find`, `ls`, `mktemp`, `patch`, `readlink`, `realpath`, `stat`, `tree`, `truncate`
  - text: `awk`, `base64`, `cut`, `fmt`, `grep` (also as `rg`), `head`, `less`, `printf`, `sed`, `seq`, `sha256sum`, `shuf`, `sort`, `tac`, `tail`, `tee`, `tr`, `uniq`, `wc`, `xxd`, `yes`
  - packed files: `gzip`, `tar`, `unzip`, `zip`
  - programs: `bash` (also as `sh`), `lsof`, `nohup`, `pgrep` (also as `pkill`), `setsid`, `sleep`, `test` (also as `[`), `time`, `timeout`, `tmux`, `xargs`
  - this computer: `date`, `free`, `id`, `nproc`, `open` (also as `xdg-open`), `tty`, `uname`, `uuidgen`, `whoami`
  - the internet: `curl`, `git`, `wget`
- Use an existing JavaScript library where there is a good one, and put the familiar command in front of it.
- What a command prints appears as it comes, also inside `bash` and in a pipe, and stopping `bash` stops everything it started.
- `bash` inside `bash` reads what is typed or piped into it, as deep as one likes. Ctrl+C ends what runs in front, and never a job that was sent into the background with `&`.
- Whoever asks for a shell gets our `bash`, as `bash` or `sh`, by name or as `/bin/sh` or `/bin/bash`: `npm run`, Node's `exec`, a coding agent, and the action `run`.
- The shell people type into in Terminal stays the runtime's own, which is quicker and has a history. Anything typed there that it can't read works after `bash -c`.
- They start quickly. Half a second is fine, and a second and a half is only for `bash`.
- `npm`, `npx` and `node` are the runtime's own, with [what it does about machine code](apps/works-here.md#not-as-on-other-computers). Leave them alone.

How they behave. All of this is firm.

- **Never give a wrong answer quietly.** An option that would change the result and isn't supported gives an error on standard error and a failing exit code. An option that only changes the looks may be ignored with a note there.
- They print what the original prints, byte for byte in everyday use, and use its exit codes: `grep` gives 1 for no match and 2 for an error, `diff` gives 1 for a difference, `test` gives 1 for false, a missing command is 127, and `git` gives 128 when it can't go on.
- One bad file doesn't stop the others. Report it, carry on, and end with a failing exit code.
- In a pipe, standard output carries only the result. When the reader goes away, end quietly. One command without an end mustn't take the whole tab down with it.
- `yes | base64 | head -1`, `grep -m1 y <(yes)` and `seq 1 100000000 | head -1` end at once and need little memory, on this computer and in the runtime.
- The same goes for files without an end: `tr -dc a-z < /dev/urandom | head -c 8` makes a random word at once, and `/dev/zero` gives zeros, also where the runtime has no such file.
- They read standard input as a stream.
- `less` shows a page at a time in a terminal, also in `git show | less` and `seq 500 | less`. The runtime gives a program in a pipe no terminal, so the text has to reach `less` another way, such as in a file.
- `ls` prints one name per line when it isn't writing to a terminal.
- They live in `/home/me/.harbour-os/bin`, put there at every start, which comes before the runtime's own commands in `PATH`. The person's own programs in `/home/me` are never touched by this. [An app's commands](apps.md#its-commands-work-in-terminal) come after ours.
- `rg` is what coding agents search with, and they choose the options. It needs at least `--files`, `--hidden`, `--follow`, `--no-ignore`, `--glob` (also with `!`), `--type`, `--max-depth`, `--max-columns`, `--sort` and `--sortr` with `path` and `modified`, `-n`, `-i`, `-c`, `-l`, `-A`, `-B`, `-C`, `-e`, and `-U` with `--multiline-dotall`.
- `make`, `gcc` and other things that can't work here say so by name.

## How they are kept

They are a part of their own, in `harbour-os/commands`, and know nothing about the desktop. All of this is firm.

- `node commands/build.js OUT` fills the folder `OUT` with everything that belongs in `/home/me/.harbour-os`. `OUT/bin` has one file for each command, named after it with no ending, which starts with `#!/usr/bin/env node`. Whatever they need besides is in `OUT/lib`. Together it is less than 4 MB. The first time, it fetches its libraries from npm.
- One command can be tried with plain Node on any computer: `node OUT/bin/grep -c a file.txt`. That is how they are tested, side by side with the real ones. The tests give `PATH` a value of their own, so that no program that happens to be on that computer changes what comes out.
- Each small command is a file in `commands/small`, and `bash` and `git` have a folder each.
- This is a pack that carries its code. It is tested, and what is there stays as it is, except for what `type` says about [an app's command](apps.md#its-commands-work-in-terminal) and how [`git` asks for a key](commands/git.md). What it can't do is in its `NOTES.md`: there is no way for `lsof` to name the program that holds a port, or for `df` to say how much room there is.

## open

`open` shows what somebody names, as on a computer with a screen. Programs use it too, to see whether what was made can be opened. All of this is firm.

- A link opens in a window if it leads to a port of this computer, and otherwise in a new browser tab. Browsers only allow that right after somebody has pressed something, so if this one doesn't, a notice says "`NAME` wants to open `example.com`", with **Open the page**. The exception is one that [signs somebody in](programs/signing-in.md).
- A web page, which is a file ending in `.html`, `.htm` or `.svg`, opens in a window of its own, with the file's name as its title. A small server of ours shows the folder that the file is in, to this window only, so its pictures, styles and other pages work. It ends when the window is closed.
- Anything else, a folder too, opens in Files.
- It is done, with 0, as soon as the window is there, and prints nothing. It takes several at once.
- If there is no such file, it ends with 2 and says so. Where there is no desktop to ask, it says so after 5 seconds and ends with 1.

## Opens into

- [git](commands/git.md), [curl](commands/curl.md) and [tmux](commands/tmux.md): what each of these can do.
- [What the desktop does for the commands](commands/desktop.md): for programs only.
