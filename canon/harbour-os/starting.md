# Starting up

Open the address, and a few seconds later there is a desktop.

- **Until the desktop can be used, it isn't shown.** A page of its own fills the tab, in the colours of the look that was chosen, with nothing of the desktop behind it or on it: no icon, no dock, no button that doesn't work yet. Half a desktop looks like a broken one.
- On it a small sailing ship, drawn in thin teal lines, comes in over a line of waves to the middle, and drops anchor as the desktop is ready. The water sinks and becomes the dock, and the desktop is there, whole. It never makes anybody wait: when the desktop is ready sooner, it is there sooner.
- Below the ship one line says what is happening, in the words of `status`: "Getting ready", "Bringing back your files, 40 of 170 MB", "Starting what was open". It changes when the next thing begins, and has a number only where the total is known.
- **When it takes longer than usual, it says so.** After 10 seconds in which nothing moved on, a second line says what it is waiting for, and that nothing is lost. After 30 there is a button as well, **Load the page again**. It goes on trying meanwhile, and the button goes away when it moves on.
- `status` gives the same while it starts: what it is doing, how far it is, since when nothing has moved, and whether anything is at risk. Whoever wants less movement sees the ship lie still. [The drawing](starting/arriving.html) shows it, and how it moves is firm.
- What happens in which order is in [Parts](../parts.md#starting-and-restarting). Saving begins last.
- On the first visit there is one window, Welcome. It says what kind of computer this is: "This is a computer that lives in this browser, on this device. What you make stays here until this browser's data is cleared, which the browser may also do by itself when the disk is nearly full." And that it is an experiment.
- It has buttons that do something: play a game, write a note, try an example that serves a page, open the store, open a terminal. On a phone they stand in this order, and with a keyboard the terminal comes first.
- It says what a person can do here, and not with which technology. It closes by itself when another window opens, and can be opened again from the app list.
- If closing or reloading the tab would lose something, the browser asks first.
- When starting fails, a card says what happened and what to try, with a button that reloads the page, and [Take a copy](files/room.md) beside it when there is no room. Known cases:
  - The runtime's files, which come from the same server as the page, can't be fetched within 30 seconds.
  - The page arrived without the headers it needs.
  - The browser has [no room left](files/room.md#when-there-is-no-room-to-start).
  - The browser can't do it. Chrome and Edge on a computer can. Others may not.
- A new version never reloads the page by itself, because that would stop every program. A notice offers it.

## As an app on your computer

The browser can install the page as an app, with an icon and a window of its own.

- The page has a web manifest with the name "Harbour OS", the colours, `display: standalone`, and icons of 192 and 512 pixels, one of them fit for being cut to a circle.
- The icon is Harbour's own anchor, a teal line (`#0d9488`) on white, with round ends. It is the one on harbour.cat's home page: in a field of 24 by 24, with a line 2 wide, a circle of radius 3 around 12,5, a line from 12,22 to 12,8, and the path `M5 12H2a10 10 0 0 0 20 0h-3`.
- The same drawing is used wherever Harbour OS shows its sign, and on the landing page, and there is no second one.
- It has the same workspaces as a tab, because the browser keeps them in the same place, and opens the one used last. Each is open in one place at a time, as with two tabs.
- Settings offers it with a button when the browser says that it can be installed. Nothing asks by itself.
- It still needs its server to start.

## Opens into

- [Hosting](starting/hosting.md): serving it from a server of one's own.
- [The relay](starting/relay.md): how programs reach services that refuse web pages.
