# tmux

`tmux` starts a program in [a window of its own](../programs/opens-another.md), for programs that hand out jobs. It does what those ask of it, and all of this is firm.

- It knows `new-session` with `-d`, `-s`, `-c` and a command, `has-session`, `list-sessions`, `list-panes`, `capture-pane` with `-p`, `send-keys`, `kill-session`, `kill-server` and `-V`, also as `new`, `has`, `ls`, `lsp`, `capturep` and `send`. `-S` and `-L` name a server, and each server has sessions of its own.
- `new-session -d` is done as soon as the program is alive, and the program runs in the folder and with the whole environment of whoever asked, with a real terminal. A command given as several words is started directly, and one given as a single word by our `bash`.
- `-t` takes a name. With `=` before it the whole name has to fit, and otherwise its beginning is enough. A `:` and what comes after it is left out, because each session has one window.
- `-F` knows `#{session_name}`, `#{session_created}`, `#{session_attached}`, which is 1 when its window is the one in front and otherwise 0, `#{session_windows}`, `#{window_activity}`, when its terminal last printed something, `#{pane_id}` and `#{pane_pid}`. Another one is an error.
- `#{pane_pid}` is a process that lives exactly as long as the session, and whose end ends the session. It has the program as its child.
- `capture-pane -p` prints the lines that the terminal shows now, without colours.
- `send-keys` types into the terminal through the desktop, so it reaches whatever runs there, as a person's keys do. It knows `Enter`, `Escape`, `Tab`, `BTab`, `Space`, `BSpace`, `Up`, `Down`, `Left`, `Right` and `C-` with a letter. Everything else, and with `-l` everything, is typed as it is.
- `kill-session` ends the program and all it started, with `SIGHUP` first, and is done when it has ended and its window is gone.
- Its errors are the original's, word for word and with 1: `no server running on PATH` when that server has no session, `can't find session: NAME` and `duplicate session: NAME`.
- What would need several terminals in one window, such as `split-window`, or a terminal inside a terminal, such as `attach-session` and `new-session` without `-d`, ends with 1 and says that each session here is a window on the desktop.
- Where there is no desktop to ask, such as on a computer, it says so after 5 seconds and ends with 1.
