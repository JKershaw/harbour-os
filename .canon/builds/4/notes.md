# Desktop: notes

`index.js` exports `create(os)`. `place.js` is only sums. `needs.json` has xterm.js 5.5.0 and two of its add-ons.

Try it, from anywhere: `node --test desktop/test/*.test.js`, `node --test desktop/test/desktop.browser.js` (stand-ins for the other parts, 15 seconds) and `node --test desktop/test/real.browser.js` (a real shell and real servers, 15 seconds). The last two need `npm run build`.

## What the pages left open, and what was decided

- **Starting line.** "One line that says what is happening" is on the page of Starting, so Starting draws it, and the card when starting fails. Desktop is the first thing in `<body>`, so whatever Starting puts there with a `position` lies above it. Until things are ready, the app list says the stage and opens nothing.
- **Welcome** closing by itself is left to Starting for the same reason. New windows are placed as if Welcome weren't there.
- **The +** stands still and so can't be the middle of a growing row. It has a fixed place left of the middle, and the tiles grow to its right.
- **The Assistant's window** is 380 wide and as high as there is room, because 640 would leave no room beside it in a tab of 900. It is a window on the desktop like others, so it moves when the desktop is moved. If a page needs room beside its main window there, the main window moves, and not the desktop.
- **`at.below`** in `appMenu` and `askUninstall`: `true` opens downwards from `y`, `false` upwards, a number is where "below" starts when `y` is where "above" ends, and without it it goes where there is room.
- **`open` with `args`** and without `new` starts another one, because otherwise the words would be ignored.
- **What a phone doesn't have** is refused with the code `failed`.
- **A page that led to another port**: the page loaded something by itself just as the port opened, or somebody pressed something in it in the 10 seconds before. The desktop can't see a frame's address, so this is as close as it gets.
- **A page without HTML** counts as loaded when nothing more has arrived in its frame for 3 seconds. If such a server needs longer than that for its first answer, it is called loaded too early.
- **Errors of a page that loads itself again**: only those from the last 3 seconds stay, because nobody says when the loading began.
- **Many crashes**: if two or more come within 2 seconds and nothing is alive, they are one notice. A failure notice with a button from another part, such as "Restart the runtime", takes its place.
- **A terminal whose shell calls itself `~`** has that as its title, as the pages say, but a crash and the sign-in strip then say "Terminal".
- **Closing every window that has nothing running in it** means programs that have ended. Screens stay.
- **Ctrl+K** in a terminal opens the command list, so the shell doesn't get that key.
- A minimised window that was maximised comes back maximised. A window whose terminal was chosen although it has a page comes back that way after a reload.
- Holding a finger on a tile shows the title as the first line of its menu, and not as a second thing besides.
- `Put them back` isn't an action. An AI can do the same with `arrange`.
- Notices: no more than six at once. The oldest goes.
- **A phone's keyboard** counts as up when the tab has lost more than 120px of height at the same width while a field, a terminal or a page has the keyboard. While notices stand under the title bar then, what the window shows begins below them. Otherwise they would cover the first lines, which is where a fresh shell is typed into. They take at most 45% of the height, and scroll.
- A notice about several crashes goes when each of them has been closed or started again.
- **A tile** goes to the program's next window only if the one in front can be seen: at least half of it, at 75% or more. Otherwise it first brings that one into view.
- **A cross in Show all**: a finger has 44px around it, also over the gap and the edge of the window beside it. In its own window it gets at most the upper right quarter, so the rest of even a small one leads to it. A mouse has at least 20px.
- The names of the buttons beside the zoom are the browser's own labels (`title`), which pictures of the page don't show.
- Values it keeps in the workspace are listed at the top of `index.js`.

- **The strip for signing in**: until it is known which page it is to be, **Open the page** is there and can't be pressed. An address without a `state` isn't waited for. Once somebody has pressed, nothing changes any more.
- **An empty window**: only something that can be read counts as shown. Codes for the screen don't, and Claude Code sends some long before its first letter. That is why its window stood empty without a word. An answer that the terminal gives by itself isn't typing.
- **A terminal that shows its end goes on showing it**, when a program clears the screen or the strip comes and goes. xterm.js took the browser's own moving for the person's scrolling, and "Login successful" stood below what could be seen. Only what comes after a wheel, a finger or a key counts as scrolling now.

- **Keyboards that change the field** (`keyboard.js`): xterm.js keeps the real keys. Everything else is found by comparing its field with what the program has of it. Two functions of xterm.js 5.5.0 that nobody promises, `_handleAnyTextareaChanges` and `_finalizeComposition`, are replaced in the running terminal. `keyboard.browser.js` fails if another version doesn't have them.
- With a finger as the main pointer, letters go to the program while a word is still being composed, because nearly every word is, and Claude Code's list after `/` needs them. With a mouse, a word goes when it is finished, as with Japanese before. Until then it is shown by xterm.js.
- What xterm.js itself puts into the field, which is the selected text on Linux and Android, isn't typing.
- To begin anew, the field is emptied. While something is being composed with a mouse, it isn't, or the word would be lost.
- An Enter that comes as a new line in the field is an Enter. Several lines at once are pasted.
- `os.programs.onType(id, fn)` tells that something is typed, by whomever. parts.md doesn't have it, and without it Desktop can't know that an AI typed.

## Wrong, missing or impossible

- **The runtime's shell takes back one code point for each DEL**, and not one letter: `👍🏽` needs two, a flag too, and a family of three needs five. That is so with a computer's keyboard too. When a phone's keyboard changes something before such an emoji, the shell's line isn't right any more. Claude Code counts as the page says.
- Emoji joined from several people, or with a colour of skin, are drawn wider by xterm.js than Claude Code thinks, so remains of the line can stay on the screen. What Claude Code has is right.

- Nothing tells Desktop when `bringBack` has ended, so it goes by each window. An empty shell is back when it runs, an app or a line when its pages are there again. From then on a new page comes to the front. Only a program that never shows its page again is waited for, for 2 minutes after `ready`.
- Beside the Assistant, a page that finishes loading brings its window to the front, and that can cover the title bar of one opened in the meantime.
- Nobody says when a page was pressed if our script can't get in, such as in plain text. The first press still brings the window to the front, because the frame gets the keyboard.
- "Nothing opens over the Assistant" isn't kept when less than 360px would be left beside it, as when it has been made very wide.
- The new text size of a terminal, a half's old size and the chosen side aren't in a window's record, which is firm. They are in values of Desktop's own.

## Not true yet, or not tried

- Phones were only imitated: touch, holding, pinching and scrolling were sent to Chromium, and keyboards were played. A phone's real keyboard and notches weren't tried. If a keyboard says nothing but the code 229 when something is to be deleted in an empty field, nothing happens, because that can't be told from other keys.
- iOS and Firefox weren't tried.

## Tried with the real parts

With `npm run build` and `node server.js`: a server that prints nothing, a sign-in that is refused and then accepted, with `look` in between, and a reload with an app, a shell and a line that serves a page. The rest was tried with the stand-ins.
