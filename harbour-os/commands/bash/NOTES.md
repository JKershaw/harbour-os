# bash: what it can't do, and what was decided

Built from `canon/packs/shell-commands.md` and `canon/harbour-os/commands.md`. `bash` and `sh` are the same program; `sh` turns on posix mode.

## What it can't do

- `select`, `coproc` and `/dev/tcp` give an error. So do `s///e` and `e` in `sed`, and `--parents`, `-l` and `-s` in `cp`.
- `declare -f` and `type` print a function the way it was written. The original lays it out again.
- `fg` waits for a job, but can't hand it the terminal. Ctrl+Z does nothing. `history`, `bind` and `complete` accept anything and do nothing. `ulimit` changes nothing.
- `umask` takes only numbers. `trap ... DEBUG` is accepted and never runs. `$RANDOM` gives other numbers than the original for the same seed.
- A program inside `while read x; do ...; done` gets an empty input, not the rest of the list. So does a program in a script that comes through bash's standard input (`... | bash`, `bash <<EOF`), so that the lines after it are still run; the original gives it what it asks for of the rest. Only a shell asked for by way of a program (`env bash`, `timeout 9 bash`) is given it. A program can't be asked how much of a pipe it has read, and handing it over would end the loop after one line. In a group such as `{ read x; node y.js; }` the program gets everything that is left.
- `<( )` as a word streams for `awk`, `base64`, `cat`, `cut`, `grep`, `head`, `nl`, `rev`, `sed` and `uniq`, and `>( )` for `tee`: the name stands for a pipe. Not for `grep`, `sed` or `awk` with `-f`. Anything else, such as `node x.js <(command)`, gets a file after `command` has ended. `< <(command)` and `> >(command)` stream.
- What bash holds in memory (`$( )`, a command that reads all its input, a line that doesn't end, a `<( )` put in a file) stops at 256 MB with a message. `sort`, `shuf` and `mapfile` count 100 bytes for each line too, against 512 MB.
- `cat -n <(command)` and other options that the library's `cat` handles wait for `command` to end.
- `timeout` on one of bash's own commands stops waiting for it, but can't interrupt it halfway.
- In expressions, POSIX takes the longest of several alternatives and JavaScript the first. This is put right only for plain words, as in `a|ab`.
- `jq`, `join`, `split`, `column`, `strings` and other commands that have no file in `commands/small` are the library's. They have fewer options than the originals. An option they don't know is passed to the program of the same name in `OUT/bin`, if there is one, and is an error if not. Some of their error messages have other quotation marks.
- Large inputs to the library's commands are held in memory.

## What was decided

- **The library's interpreter isn't used, only its commands.** It gives output when everything has ended, runs the parts of a pipe one after another, and has no `&`. Then `cd app && npm run dev` shows nothing, and `npm run dev | grep x` never does. The page's advice, to start a single program directly, doesn't cover those. So the shell in `src` is ours. How long it takes to start in the runtime hasn't been measured.
- **Some of the library's commands answered wrongly without saying so**, which the page forbids: `sort` put `Date` after `banana`, `sed -i.bak` made no copy, `wc` and `uniq -c` had other widths, `ls -l` hid links, `cut` and `od` missed options. Small versions of ours, in `src/own`, take their place inside a script. They are as quick, and most of them print as they read.
- For `awk`, `find`, `rg`, `date`, `diff`, `tar`, `tree` and most others that have one, the program in `OUT/bin` goes first, for the same reason. The list is `PROGRAM_FIRST` in `src/library.js`.
- When a line-by-line command of the library is still waiting for more input a second after the first of it, the program of the same name takes over, because it prints as it reads.
- A program of the person's own that comes earlier in `PATH` is always used.
- In the runtime a child isn't given an open file: bash copies the bytes itself (`copies` in `src/streams.js`). `HARBOUR_NO_FDS=1` does the same on any computer, for testing.
- `cmd &` lives on after bash has ended, as in the original. Stopping bash stops everything it started, those too; the original would leave them.
- In a job (`cmd &`, `( ) &`), `cat`, `sleep`, `tail` and `yes` are the programs in `OUT/bin` and not bash's own, so that `pgrep` finds them by name and `kill` reaches them.
- `fold` is written here (`src/own/small.js`) and prints each line as soon as it is full, because the library's waits for the end of a line.
- An unfinished `x=(1 2` ends with 2, as other unfinished lines do. The original gives 1.

## Ctrl+C

What bash does itself (`sleep`, `read`, loops, `wait`, its own `cat`, `sort` and so on) is no program that the system could end, so bash ends it (`src/interrupt.js`):

- In a shell that is typed into, the whole line is given up and `$?` is 130. A script dies of the signal. With `trap ... INT` the wait is cut short, the trap runs and it carries on. With `trap '' INT` nothing happens.
- While a program runs in front, that program decides. If it lives on, so does the line; bash's own `sleep` and `yes` beside it in a pipe still end.
- A job (`cmd &`) is started `detached`, so it has a group of its own and a terminal's Ctrl+C never reaches it. When bash passes on a SIGINT itself, it leaves jobs and whatever has its own group out. A `wait`, a `$( )` or a pipe that waits for a job is cut short, and the job lives. `fg` brings one to the front: then Ctrl+C is sent to its group.
- Because of that, a job is not ended with its terminal once bash itself has ended, and the runtime's `kill()` of a program doesn't reach a job directly (bash stops its jobs when it is asked to stop). `kill 0` in a script reaches the jobs too.
- A command of the library that is busy computing is not interrupted.
- Tried in a pseudo-terminal on macOS, also with `HARBOUR_IN_TAB=1`. Not tried in Harbour OS's runtime.


In the runtime a program may not hear that its reader has gone (not tried there). So:

- bash stops a program, and all it started, 100 ms after something it wrote could not be delivered. Its output is read and thrown away until then.
- What bash copies into a program, and its own `yes` and long loops, pause on a timer. `setImmediate` may leave too little room there. A program is fed no faster than its input takes it, with a pause after each 256 KB.
- A file without an end (`/dev/urandom`, `/dev/zero`) is read with a short rest after each 64 KB, by bash (`src/streams.js`) and by the separate commands (`../lib/cli.js`).
- Where there is no `/dev/zero`, both make the zeros themselves. It is known by that name only.
- A program is stopped with the signal itself. Nothing is written into files for it.

## Typed into

- All shells of one program that are typed into share one reader of the keyboard (`src/keyboard.js`): a second reader on the same keyboard hears nothing. They also share its history.
- What is piped into `bash -i` is read a line at a time, with no line editor, so that the next shell gets the rest.
- On a computer, Ctrl+D given to a command that reads the terminal (`cat`) ends the keyboard for Node, and bash says so and leaves. The original goes on. The runtime's Ctrl+D ends no program's input (`packs/webcontainers.md`).

## Testing

`node --test bash/test/bash.test.js`. Lines without an end are in `test/endless.test.js`, with the lines in `test/endless/lines.js`. Cases are in `test/cases`; `node test/compare.js OUT shell` shows what differs. Nothing here runs in the runtime.
