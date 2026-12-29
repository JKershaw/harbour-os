# A program that opens another

Some programs hand out jobs, and want each one in a terminal of its own that goes on without them. Harbour does, when it has Claude Code do something. On a computer they ask `tmux` for that, and here they ask [ours](../commands/tmux.md). Each session is a window on the desktop, so that somebody sees every job that is running, can read along, and can type into it.

- The window opens behind the one in front, and the keyboard stays where it was. When it was [`open`](../commands.md#open) that asked, somebody wants to see it, so it comes to the front.
- Its title is the one that the program in it gives its terminal, and until then the session's name.
- Otherwise it is a program in a window like any other. It is in `list`, `look` and `read_terminal`, and can be typed into and stopped.
- The program that opened it can type into it too. That takes its turn with what a script types, and shows nobody as using the desktop.
- It goes on when the program that opened it has ended or its window was closed.
- When the program that opened it ends it, its window closes too. That isn't a crash, and nothing is said about it. When it ends by itself, its window stays, as every other does.
- After a reload neither it nor its window comes back. Whoever opened it decides about that, and finds no session there. The same goes for a page that `open` was showing.
