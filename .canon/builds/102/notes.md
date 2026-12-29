Start: node build.js OUT
Packs: shell-commands

# What the small commands can't do

An option that isn't listed as supported is refused with a message and a failing exit code, unless a line here says it is ignored.

## All of them

- They compare and sort as in the C locale, by bytes. `ls`, `sort`, `find` and globs don't follow a language's alphabetical order.
- `find`, `grep -r`, `du` and `tar -c` go through a folder in order of name. The originals go in the order the disk gives.
- Messages on standard error are not always worded as the originals word them.
- `--help` says only that this is Harbour OS's version (`grep`, `rg` and `sed` list their options).
- A file name that isn't valid UTF-8 can't be handled, because Node gives names as text.
- Patterns are run by JavaScript. The longest match is taken only among the alternatives at the top level of a pattern, so `(a|ab)(c|bcd)` can match less than the original would. There are no collating elements. A pattern such as `(a*)*b` can take minutes.

### In WebContainers

- The runtime takes everything a program writes at once, without making it wait. A producer much faster than a reader that is still reading uses memory.
- A reader that has gone is noticed by whoever set up the pipe. Our `bash` stops the writers. In pipes of the terminal's own shell, `jsh`, each command has to hear it for itself, which ours do by pausing now and then.
- A command that holds all its input through `readAll` in `lib/cli.js` stops at 256 MB with a message.
- A `node` program that writes in a loop without pausing is slowed: a short rest after about 32 writes. 50,000 calls of `console.log` take 6 seconds or more.
- A `node` loop without a pause in a `jsh` pipe (`node loop.js | head -1`) goes on after its reader has gone, until Ctrl+C or closing the window.
- The terminal's own shell, `jsh`, has its own `echo` and `time`, and uses those before these. Scripts run by `bash` are not affected.
- Ctrl+D doesn't end what is typed into a program, so `cat` with no file waits until Ctrl+C.
- In the interactive `bash`, Ctrl+C doesn't interrupt what `bash` does itself, such as its `sleep`. On other computers, Ctrl+D at a `cat` or `read` that is `bash`'s own ends `bash` too.
- There is no `/dev/stdin`, `/dev/stdout` or `/dev/stderr`. `cat`, `grep`, `sed`, `awk` and `tee` accept the names they most often meet. Others may say the file is missing.
- It can't say what standard input is. `rg pattern` with no file waits for what is sent, and searches the folder if nothing is. So `cat empty | rg pattern`, typed into `jsh`, searches the folder too. In `bash` it doesn't. If a program keeps `rg`'s input open and sends nothing, `rg` waits, as the original does.
- `umask` and the marks that go with it are ignored: files are always made 664 and folders 775.
- There is no `/dev/zero`. `cat`, `head`, `tr`, `base64` and `od` give the zeros themselves. `cp`, `ls`, `stat`, `test -e`, `grep` and `sed` inside `bash`, and programs of the person's own say that the file is missing.

## Command by command

| Command | What it can't do |
| --- | --- |
| `awk` | No `\|&`, `@include`, indirect calls, `PROCINFO` or arrays of arrays. `RS` can't change while a file is being read (say it in `BEGIN`). A program with a plain `getline` reads all its input first, so it can't follow an endless stream, and can't also have `BEGINFILE`. `rand()` gives other numbers than the original. `index`, `substr` and `match` count an emoji as two. Features are gawk's where gawk and mawk differ; it was compared only with mawk |
| `base64` | Nothing known |
| `basename`, `dirname` | Nothing known |
| `cat` | `-u` is ignored, as it changes nothing |
| `chmod` | No `--reference` with a space |
| `comm` | Nothing known |
| `cp` | No `-l`, `-s` or `--parents`. `-a` keeps modes, times and links, but not owners or hard links. Copying a folder into itself is refused at once; the original copies part of it first |
| `curl` | HTTP/1.1 and HTTPS only. Only the options the page names, their long names and `--url`; so no `-k`, `-c`, `--form-string` or `--retry-connrefused`. `-w` knows the page's variables. No `{}` or `[]` for several addresses. No progress meter, and `-v` says less. `-i` writes `Name: value` whatever the spacing was. No proxy, also with `http_proxy` set. No `Expect: 100-continue`. Cookies kept by `-b FILE` follow the plain rules, without the public suffix list. In WebContainers a failure to reach an outside host is always 7, and `localhost` servers are the ones in the tab |
| `cut` | `-c` counts bytes, as the original does |
| `date` | `-d` reads the usual forms (ISO, `5 Mar 2024`, `@seconds`, `yesterday`, `3 days ago`, `next friday`), not everything the original does; the rest is "invalid date". The clock can't be set. Names of time zones come from the browser |
| `df` | In WebContainers it can't say how much room there is, and fails. No `-T` or `-i` |
| `diff` | No context format (`-c`), side by side (`-y`), ed scripts, `-p`, `-E`, `-t` or `--no-dereference` |
| `du` | Sizes are what the runtime reports as blocks, or a guess from the file's size. No `-H` |
| `echo` | Nothing known |
| `env` | `-S` splits only at spaces |
| `file` | Knows common pictures, archives, fonts, programs, JSON, HTML, XML, scripts and text. Doesn't guess a programming language, or the size of a JPEG |
| `find` | No `-ok`, `-fprint`, `-fls`. `-regextype` is ignored: patterns are read as JavaScript's, with `\\(`, `\\)` and `\\\|` also understood |
| `grep` | `-P` is JavaScript's patterns plus `\K`; possessive and atomic groups and recursion are refused. No `-T` or `--exclude-from` |
| `gzip`, `gunzip` | No `-l`, `-v`, or `-N` when unpacking. No `.Z` files. The compressed bytes differ from the original's, and unpack to the same |
| `head`, `tail` | `tail -f` looks five times a second |
| `less` | Shows a screen at a time with space, `b`, `d`, `u`, `j`, `k`, `g`, `G`, `/`, `n`, `N`, `q`, and prints what fits on one. No `F` to follow, and the search is for plain text. Most options are ignored. It reads on as it is needed, so `yes \| less` works; there `G` goes to the end of what has come. In WebContainers it keeps 64 MB of what comes through a pipe, and says so where it stops |
| `ln` | No `-b` |
| `ls` | No `-X`, `-c`, `-u`, `-Z`. Colours only for folders, links, programs, archives and pictures |
| `lsof` | In WebContainers there is no list of open files or ports. `lsof -i :PORT` prints nothing and ends with 1 when the port is free, which is right. When it is taken it says so on standard error, ends with 1, and can't give the process number, so `lsof -ti:3000 \| xargs kill` doesn't work there |
| `mkdir`, `rmdir`, `touch`, `mktemp` | `touch -d` reads the same dates as `date -d` |
| `mv` | No `-b`. `-n` succeeds when it leaves a file alone, as coreutils does except version 9.4 |
| `nl` | No pages (`-h`, `-f`, `-d`, `-p`) |
| `open`, `xdg-open` | No options. Without a runtime `xdg-open` further along `PATH`, it prints the link and ends with 3. A web page gets a terminal window with the server in it, and the desktop gives the page a window of its own beside it; closing the terminal window ends the server, closing only the page's doesn't |
| `wget` | Only the options the page names, their long names and `--quiet`. No progress bar, and says less. No `-r`, no `Content-Disposition`, no resuming of several files into one `-O`. HTTP and HTTPS only, no proxy |
| `cmp` | No `--print-chars` or sizes such as `-n 1K` beyond plain numbers |
| `fmt` | No `-c` or `-t` (crown and tagged paragraphs) |
| `free` | In WebContainers it can't say how much memory there is, and fails. No `-s` or `-c` |
| `patch` | Unified diffs only: no context, ed or normal diffs, and no binary patches. It can't ask questions: it takes the answer that changes nothing, and says so |
| `pgrep`, `pkill` | `-f -l -a -x -i -n -o -v -c -P -u -d` and the signal. The pattern is JavaScript's. In WebContainers the list comes from `ps -ef`, and hasn't been tried there |
| `shuf`, `truncate`, `tty`, `id`, `nproc`, `uuidgen` | Common options only; others are refused. `uuidgen` has `-r` alone |
| `xxd` | No `-e` or `-E`. Not compared with the original, which isn't on the computer this was built on; nor is `uuidgen` |
| `zip` | No passwords, updating by date (`-u`, `-f`) or splitting. The bytes differ from the original's |
| `paste`, `tac`, `rev` | `tac` has no `-s` or `-r` |
| `printf` | No `-v` (that is the shell's) and no `%(...)T` |
| `readlink`, `realpath` | No `-L` or `-P` |
| `rg` | No `--json`, `-r` (replace), `-z`, `--stats`, `--type-add`, `--passthru`, `-E` or `--max-filesize`. Files are searched one at a time, in order of path. `--colors` is ignored with a note. Git's own list of what to ignore everywhere is read from `~/.config/git/ignore`, not from where `core.excludesFile` says. In a pattern, `(?i)` works only at the start (`(?i:...)` anywhere), and `(?x)`, `~~` in a class and, with `-P`, atomic groups and `\K` are refused. `-U` holds the whole file in memory. With `-U -v`, or `-U` and a pattern that matches nothing at all (`x*`), a line or two can differ from the original |
| `rm` | In WebContainers, `-i` takes all that waits in its input, and leaves nothing for the next command. So do `cp -i` and `mv -i` |
| `sed` | No `e` or `R` commands, `--follow-symlinks` or `--debug` |
| `seq` | Numbers are JavaScript's: whole numbers beyond 2⁵³ lose precision |
| `sha256sum` | SHA-256 only |
| `sleep`, `true`, `false`, `yes`, `whoami` | Nothing known |
| `sort` | C locale only. No `-R`. Everything is held in memory |
| `stat` | No `-f`. No time of birth where the runtime has none |
| `tar` | Gzip only: no bzip2 or xz. Can't add to or delete from an archive (`-r`, `-u`, `--delete`). No `-P` or `--transform`. Owners are not restored. It won't write outside the folder it unpacks into |
| `tee` | `-p` is ignored |
| `test`, `[` | No `-v` or `-o OPTION`, which belong to the shell |
| `time` | Real time only. The processor times are always 0, because Node can't ask for them |
| `timeout` | `--foreground` is ignored |
| `tmux` | Only what `harbour-os/commands.md` lists, and `-l` of `send-keys`, `%N` for `-t` and `;` between commands. No `-S`, `-E`, `-e` or `-J` of `capture-pane`, no `-P`, `-A` or `-e` of `new-session`, no `-f` of `list-sessions`. `-x`, `-y`, `-n` and `-f` are ignored with a note. `list-panes` without `-F` gives no size |
| `nohup`, `setsid` | `setsid` has `-f` and `-w`. A line of `bash` uses its own of both |
| `tr` | Works on bytes, as the original does, so it can't change `é` into `e` |
| `tree` | No `-J`, `-X`, `-H` or `-l`. Not compared with the original, which isn't on the computer this was built on |
| `uname` | In WebContainers the kernel release and host name are whatever the runtime says |
| `uniq` | `--all-repeated` takes no method |
| `unzip` | No passwords, no `-v`, and only stored and deflated files. It can't ask about a file that exists unless typed at a terminal: use `-o` or `-n` |
| `watch` | `-d` and `-c` are ignored with a note |
| `wc` | `-L` is approximate for wide characters |
| `which` | Nothing known |
| `xargs` | No `-p` or `-o` |
| `make`, `gcc`, `g++`, `cc`, `c++`, `clang`, `clang++`, `cmake`, `cargo`, `rustc`, `go`, `docker`, `sudo`, `apt`, `apt-get`, `brew` | Anything: each says why it can't work here, and ends with 127 |

## The pieces for the desktop

`lib/for-node.cjs`, `lib/run-line.cjs` and `lib/print-to-file.cjs` go into `OUT/lib`. `for-desktop.js` doesn't: it runs in the page, which imports it from here.

**`for-node.cjs`**, which is loaded into every Node program:

- It does nothing in a program that was started without `NODE_OPTIONS`, for instance with an `env` that leaves it out.
- Files are handled for a child's input, output and errors, and only if the program opened them with `fs`. Anything beyond those three isn't looked at.
- What a child prints is added at the end of the file, wherever the program had got to in it. Its input is the whole file, from the start.
- The files are only handled inside WebContainers. The shell and `rg` are led to ours everywhere.
- If a child leaves something running that holds its output, `exit` comes after a second of silence. What is printed later still reaches the file, as long as the parent runs.
- A `detached` child with a file is started by `print-to-file.cjs`, so its `pid` is the number of that small program. It passes on SIGTERM, SIGINT and SIGHUP. After a `kill -9` of it, nothing more reaches the file.
- When a terminal ends, Node in a tab ends what is still on it, as a computer does. So `nohup x &` and `setsid x &` start x `detached`, which takes it off the terminal.
- A child that isn't `detached`, but whose parent ends first, loses what it prints after that.
- `spawnSync` and the like write to the file when the child has ended, and hold its output in memory until then.
- When a program hands its own output on to a child (`stdio: 'inherit'`) and that output is a pipe, WebContainers only takes text. Without this file, `execSync(line, { stdio: 'inherit' })` in a pipe breaks as soon as the child prints bytes. With it, text comes as it is printed. A Node child that prints something else, such as a picture, says so and ends with 1, and what came through is spoiled. So `npm run picture > a.png` doesn't work there, and `node picture.js > a.png` in `bash` does. Other children (`jq`, `python3`) print everything when they have ended, if the parent waits with `execSync` or `spawnSync`.
- An `rg` counts as brought along if it lies in `vendor/ripgrep` or a package `@vscode/ripgrep…`, or if it is a native Linux program. Any other `rg` is the person's own.

**`run-line.cjs`** ends with 2 if `HARBOUR_LINE` is missing or isn't written with `encodeURIComponent`.

**`open`** (`small/open.js`) asks as the page says, through `lib/desktop.js`. For a web page the line is `'OUT/bin/open' --harbour-serve 'FILE'`, which listens on `127.0.0.1` at `PORT`.

**The desktop** also gives every program `DISPLAY=:0`. The commands pass it on and don't depend on it.

**`tmux`** (`small/tmux.js`) asks for windows as the page says. Both ends of that:

- The line it asks for is `'OUT/bin/tmux' --harbour-pane 'FILE'`. That process is `#{pane_pid}`. FILE holds the folder, the environment and the command, is readable only by its owner, and is gone once read. `folder` in the request is `/home/me`.
- A session is a folder in `/tmp/.harbour-tmux/servers/SERVER/`. `HARBOUR_TMUX_DIR` puts all of it elsewhere, for tests where `/tmp` can't be written to.
- The request has 5 seconds to be taken away, and then 60 to be answered. `new-session` then waits up to 90 seconds for the program.
- `send-keys` sends one `type` request with all the keys. What Ctrl+C then does is up to the desktop, which types as a person does.
- `kill-session` from inside its own session leaves the rest to `tmux --harbour-end`, which is started `detached`.

**`for-desktop.js`** and `git`:

- An answer is JSON with `pub`, `iv` and `token`. A no is `{"token":null}`. `git` takes the request away when it has its answer, and the answer too.
- `git` looks for `ask` beside its own `bin` and `lib`, whatever `HOME` says. It waits as long as it takes, and a no counts for the rest of the command.
- While a request is being written it is called `NAME.new`. Only names that end in `.req` are requests.
- `git` asks once for each project and use (read or send) that a command meets, not once for each command. A request is JSON with `pub`, `project`, `send` and `mac`; `mac` is over `[pub, project, send]`. `isFrom` gives `{ project, send }` or `null`, so whoever answers, in Permissions, shows and checks those.
- The desktop is asked only for `github.com/OWNER/PROJECT`. A key in `GITHUB_TOKEN` also goes to other hosts of `github.com`, as before.
- `for-desktop.js` needs `crypto.subtle`, which a page has on `localhost` and over HTTPS.

## How they are tested

`npm ci` and then `npm test`, in `commands`, run all of it in about two minutes on 4 processors. `node --test commands/test/small.test.js` builds the commands into a temporary folder and runs each line in `test/cases` twice in bash, once with the real commands and once with ours, on the same files. It compares standard output, the exit code, the files left behind, and whether a message was printed. `test/known.js` lists the lines that differ on purpose. It takes 30 to 55 seconds on 4 processors, depending on what else is running. `node commands/test/try.js FILE` runs one file of cases and shows the differences.

Those run on ordinary Node on Linux. What only goes wrong inside the runtime is tried there by `test/in-the-runtime.test.cjs`, with everything that `build.js` makes, and by the tests in `test/for-node`. They need Playwright, and `npm run build` in `harbour-os`. `node commands/test/inside.cjs small|bash|git [from] [count]` makes the same comparisons as on this computer with ours inside the runtime. Take about 100 lines at a time (20 of those in `cases/rg.js`, 6 for `git`), and one such run at a time: on a busy computer lines take longer than their 25 seconds and count as different. All of them were made on 23 December 2026. What still differs comes from the place: sizes in blocks, names of the user and the computer, the marks of new files, and names of time zones.

Things found there that any later change has to keep:

- `Buffer.indexOf` and `isUtf8` take thousands of times longer than on ordinary Node. Use `indexOf` and `decode` from `lib/cli.js`.
- Standard input can only be read as a stream. `readSync(0)` and `readFileSync(0)` fail on a pipe.
- A program that is handed another program's output, when that is a pipe, can only print text through it: other bytes are changed without a word. So `bash` never hands its own on, but copies.
- `mount` changes letters beyond ASCII. So `build.js` writes them as `\u....`.
- A program in a pipe can open `/dev/tty`, and never hears a key from it. One that is started with its parent's output as its input (`stdio: [1, 'inherit', 'inherit']`) does hear them. `less` starts itself again that way, and reads the pipe from a file.
- A writer hears that its reader has gone only if it pauses. Use `outForEver` for output that may never end. `out` pauses every 256 KB, but only if what it returns is awaited.

`test/tmux.test.js` gives `tmux` a stand-in desktop whose windows are real terminals, through `script`. It runs on Linux only, and takes about 25 seconds. **`tmux` has never run in the runtime, or with the real desktop.** Try there first: that a program started by the holder has a real terminal, that the desktop's `type` reaches one that reads in raw mode and that `C-c` typed that way stops a program, and that `kill-session` finds what was started with `ps`. On 26 December 2026 the `kill-session` test failed once, in a run of all tests, with `tmux` itself ended by a signal. It passed when run again, and the cause isn't known.

Later that day, with `curl` added, 30 of 566 failed in one full run: the 29 that the copy from before also failed there, and one of the endless lines copied as in WebContainers (`tr ... < /dev/urandom` after SIGTERM), which passed when run alone. `bash` prints `MaxListenersExceededWarning` when it feeds 50 MB into a program; it did so before too.

On 26 December 2026, in a sandbox without `/proc` and with `/tmp` closed, 29 of the tests failed, the same ones with and without that day's changes, and `in-the-runtime.test.cjs` can't start without `runtime/`.

On 26 December 2026, after the newer commands were finished: `test/open-and-more.test.js` tries `open` with a stand-in desktop, `wget` and `pgrep` beside the originals, and `test/cases/new.js` compares the other new commands. `open` and `tmux` were also run against `parts/programs/tmux.js` with stand-ins for what it does. None of them has run in the runtime.

A full run in a sandbox with `/tmp` closed had 26 tests failing and 3 cancelled: what needs `runtime/`, process substitution or `/tmp`, `lsof` with a `/proc` of another namespace (the `pgrep` test skips there, so `pkill` still has to be seen ending a program), `endless.test.js` and `for-node.test.cjs` when given 60 seconds each, and one `git` comparison outside a project, where the original names a mount point. Keep `TMPDIR` outside this folder: its `package.json` makes the scripts that the tests write into modules.

On 28 December 2026, on macOS with Node 25.9 and GNU coreutils first in `PATH`, the suite ran before and after that day's changes (`type`, `git`'s keys, `tmux`'s `HARBOUR_ASK`, Ctrl+C in `bash -c bash`): about 255 tests fail there both times, because the originals are macOS's own and there is no `/proc` or Playwright. Three tests were left out, `less shows a page at a time` (it writes to `/tmp`) and two in `bash.test.js` that leave programs running there (`stopping bash ... from node`, `a program left in the background lives on`). `tmux` was run there by hand against a stand-in desktop with real terminals. Nothing was run in the runtime.

Seen then and not changed: Ctrl+C doesn't interrupt `bash`'s own `sleep`, also through `tmux send-keys`. There is no folder `relay` here, which `parts.md` puts in Commands for Starting's relay, and `lib/for-node.cjs` speaks of a `lib/relay`.

## `curl`

`small/curl.js` uses Node's own `http` and `https`, so what it asks goes the way every program's requests go, through the relay too. `bash` leaves the library's `curl` out. `test/curl.test.js` runs it beside `/usr/bin/curl` against a server of its own, and skips that half where there is none. **It has never run in the runtime.** Try there first: that `which curl` in `jsh` names ours and not the runtime's; what a refused outside request raises (it should end with 7 and name the browser); that a request to a `localhost` server arrives with the headers as given; `-N` with an answer that comes in pieces; and a picture saved with `curl ... > a.png` typed into `jsh`. Being a Node program, it prints only text into a pipe of a Node program that started it with `stdio: 'inherit'`, like our other commands. `--unix-socket` has not reached a socket that answers: the sandbox it was made in allows none.

## Choices made where the pages say nothing, or can't be met

- The page says that `less` shows a page at a time "also in `git show`", and that `git` uses no pager. Here `git show | less` does, and `git show` alone prints everything, because a coding agent in a terminal would wait for ever at a pager.
- `build.js` runs `npm ci` in `commands` first when the libraries for `bash` and `git` aren't there. That needs the internet, once.
- `OUT/ask` is made empty by `build.js`, because the runtime can't watch a folder that isn't there. `git` makes it too if it is missing.
- `lsof` and `df` can't do their job in WebContainers. They fail and say so, instead of printing an empty answer.
- The small commands use no libraries. Each command loads only Node's own modules and the files in `lib`, so that it starts quickly and matches the original's output exactly. `awk`, `sed`, `tar`, `diff` and unzipping are written here.
- `tree` draws in UTF-8 unless `LC_ALL` is `C`.
- When the reader of a pipe goes away, a command ends with 141, which is what a shell shows for the original.
- `OUT/lib/small` and `OUT/lib/lib` each say that they hold modules, so nothing else under `OUT/lib` is affected.
- `commands/package.json` says `"type": "module"` for the whole of `commands`. A `build.js` in `bash` or `git` that uses `require` needs its own `package.json`.
- A `GITHUB_TOKEN` that GitHub refuses ends `git` with 128; the desktop isn't asked, because the page says that a key that was set is used. This includes an app's `GITHUB_TOKEN` setting whose key has run out, which `git` can't tell from one that somebody set.
- A key or name typed into an address stays in the remote's address in `.git/config`, as with the original, and `git remote -v` shows it. It is left out of the reflog.
- `type NAME` says `NAME is PATH, from the app ID`. `type -t`, `type -p` and `command -v` say what they always did.
- `git clone --progress` says how much has come. The Store shows it.
