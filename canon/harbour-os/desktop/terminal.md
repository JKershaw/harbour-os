# Terminal

A real terminal inside a program's main window. Every program has one, whether or not it also serves a page.

- It uses xterm.js. Colours, full-screen programs, copy, paste and links work as they do in any terminal.
- It shows what the program has printed since it started, as much as is [kept](../things/records.md#a-programs-record), including before the window was opened or while it was hidden.
- When the window or the text changes size, the program is told the new number of columns and rows. It is told once at the start too.
- Ctrl+wheel or a pinch over a terminal changes the text size of all terminals, from 8 to 24px, and it is kept. It starts at 14, on a tablet at 12, and on a phone at 10, which gives about 60 columns on one held upright. So do **Smaller** and **Larger**, as for [any window](windows.md#larger-and-smaller).
- Ctrl+C copies when text is selected, and is sent to the program when it isn't. Ctrl+V pastes. Selecting text works at every zoom of the desktop, which xterm.js doesn't manage by itself.
- The person's typing and an AI's typing go to the program through the same place, in the order in which they arrive there. Several lines at once, typed by an AI or pasted, reach a shell that is waiting for a command one by one, each after the one before has ended. Any other program gets them all at once, as a paste.
- Nothing that is typed is ever lost or mixed up, however quickly it follows an Enter.
- A link that runs on to the next line because the terminal is narrow is still one link. A link to `localhost` opens the window with that page. Any other link opens a new browser tab when somebody presses it.
- **What stands in the field of a phone's keyboard is what the program has.** Such a keyboard changes what it has typed already: it corrects a word, puts another one in its place, or takes one up again. By itself xterm.js then sends the whole line once more, and again with each letter after it. It was seen on the owner's phone when `youre` became `you're`.
  - So we compare the field with what has been sent, from the beginning. From the first difference on, the program gets a DEL (`0x7f`) for each letter that was there, and then the new ones.
  - Enter, an arrow, Tab, Esc, Ctrl with a letter, pasting, and what somebody else types begin anew. A correction never takes away more than was typed since then.
  - The key for deleting works also when nothing is left in the field, because something can still stand in the program.
  - It doesn't matter whether the change comes together with the key, a moment after it, or with no key at all.
  - The keyboard keeps its suggestions and corrections, because sentences are written to an AI in there.
- On a phone, a row of keys under the terminal gives Tab, Esc, Ctrl, the arrows, Paste and Copy. Copy takes the selection, or everything if nothing is selected. The row moves sideways when the keys don't all fit.
- When the program ends, a line drawn by the window, and not printed into the terminal, says so: "Finished", "Finished (code 1)" for a line whose code whoever asked for it has been told, "Stopped", or "Crashed (code 1)", with a **Start again** button.
- Open Terminal and you get the shell in the home folder, ready to type.
