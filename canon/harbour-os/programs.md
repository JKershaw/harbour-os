# Programs

Opening an app starts a program, and its window opens at once with the terminal showing. If the program serves a web page, the page slides up over the terminal. If it crashes, the page slides away and the terminal is there with the reason.

- One rule covers web apps, command-line tools and plain shells. Nobody has to say which kind an app is. Harbour OS finds out by watching.
- The person can turn a window over at any time, from page to terminal and back, and loses nothing.

## Starting

- The program is started directly and not from inside a shell, so that its exit code is its own and it has a real terminal. In the Terminal app, the shell is the program.
- Each start reads the app's record afresh. "Start again" with changed settings uses the new ones.
- It gets: the app's settings, `PORT` with a number no other program was given, counting up from 4001, `HOME`, `PATH`, and the terminal's size.
- `npm`, `npx`, `pnpm`, `yarn` and `npm install -g` all work with these, from the first start.
- If an app's packages or its code [weren't saved](files/room.md#when-there-isnt-room-for-everything), they are fetched before it starts, and until then its window says so, with how far it is. If that fails, it says why, with **Try again**.
- "Start again" makes a new program in the same window. If the old one is still alive, it is stopped first.
- A command that doesn't exist is a crash with a clear sentence, not a program that seems to be running.

## Whose page is it?

When a program starts serving on a port, the runtime says so. That is the only sign that counts; words such as "listening" in the output don't.

- The page belongs to the program that opened the port, however many steps below the program it happened. The runtime can usually tell.
- If it can't, go by the `PORT` number that was handed out, then by whichever program was started or typed into last. A page is never dropped because nobody knows whose it is.
- The first page of an app's program goes in its main window, and so does that of a program which `open` started to show a web page.
- A page served from Terminal otherwise, and any second page, gets a window of its own.
- **One page leads to another.** If a page goes to an address of the same program at another port, or opens one after somebody pressed something in it, that is one thing going on: the new page takes the place of the one that led there, in its window.
- That also holds when the page only goes there later, and the new one has had a window of its own until then. That window closes, unless somebody has pressed something in it.
- Whatever the program answers counts as a page, even if it is plain text or an error. Only 426, "Upgrade Required", doesn't: such a port is there for a page to talk to, as with Marp's live reload, and gets no window.
- A new page comes to the front, but the keyboard stays where the person was typing.
- Until the page has something to show, the terminal stays in front. Wait a quarter of a second more before sliding, to avoid a white flash, and half a second if the program has never shown a page, because that port may only be the way back from [signing in](programs/signing-in.md).
- When the port closes, the page goes and the terminal comes back. If the program serves again, its page is loaded afresh, even when the address is the same.
- If the app served a page the last time and hasn't after 10 seconds, its window says how long it has been.
- Many programs ask for their own address to be opened as they start, sometimes before the port is there. That isn't a failure. Wait for the port for up to 30 seconds, and only then say that nothing is served on it.
- Some pages forbid being shown inside another page. Here there is no other way to show them, so that rule is taken out of what a program answers.
- Our own script, which lets [Controls](controls.md) see the page, is let in too, and so are the runtime's own. To a page with a rule about scripts that adds `'self'` and `'unsafe-eval'`. The rest of the page's rules stay as they are.

## While it starts

- A program in a terminal is finished starting when it runs. An empty window never stands there without a word.
- If it has said nothing after a second, its window shows "Starting `NAME`" with something that moves. That goes with the first letter it says or the first page it shows, and as soon as somebody types into it, because some programs only wait to be told something.
- If there is still nothing after 30 seconds, the words change and count: "`NAME` hasn't shown anything for 40 seconds. On a phone, starting can take a minute or more." With them is **Start again**.
- Only a program that is known to show a page, because it has shown one before, is said to be late with it.

## When something goes wrong inside a page

A page can break while its program is fine, and then it only looks wrong. So Harbour OS listens for three things in every page: an error that nothing caught, a promise that failed and that nobody looked at, and whatever the page itself logs as an error.

- They belong to the window that shows the page. [Telling you things](desktop/telling.md) says how they are shown.
- They never change the program's record. The program hasn't crashed.

## Programs that other people wrote

They expect an ordinary computer, and some of what they do goes wrong here without a word. These are ours to mend, for every program and not just for one. The file that [Commands](commands.md) loads into every Node program does it.

- Giving a program they start an open file to write to. What it prints reaches the file, and it has ended only when everything is in there.
- Bringing a native `rg` of their own, as coding agents do. Ours answers in its place.

## Stopping

- Ask first. If the program is still alive after 5 seconds, force it. If even that fails, say that it didn't stop, and offer to restart the runtime.
- Whatever the person closed stays closed all the same, and doesn't come back after a reload either. The program counts as stopped from then on, so its app can be started again and uninstalled.
- Stopping a program stops everything it started, and all of it gets the same 5 seconds. It is asked once and not twice, because the second time ends many programs at once.
- When a Terminal is closed, the shell ends at once, but a server that was running in it still has its time to save what it was doing.
- The same goes for every other reason to stop: uninstalling an app, restarting the runtime, or moving the workspace to another tab.
- Whoever asked is what makes it "stopped" and not "crashed". The exit code doesn't.

## When everything dies

The runtime can run out of memory and take every program with it.

- When two or more programs crash within 2 seconds, none are left, and the runtime can't run even a tiny program any more, show one clear message and not a pile of crashes.
- It has a button that restarts the runtime, puts the files back and starts the same programs again. If the files can't be saved first, say so before restarting.
- It can also stop answering while nothing seems to have crashed, because a save or an install took the last of the memory. So while a save, an install or an action has waited for it for 20 seconds, try a tiny program now and then.
- If there is no answer to that either, show the same message, and say that it probably ran out of memory.
- Whatever was waiting ends with that reason. Nothing ever waits for a runtime that has gone.
- One program that dies without a word, while the others live, is noticed within 5 seconds, and is a crash like any other.
- Its files can't be saved any more then, so the message itself says how old the last save is, and one press on its button is enough.

## By itself again

- An app's page in the Store has the switch **Start again after a crash**, which is off. With it on, a program that crashes is started again after 2 seconds, in its window, and the window says so.
- After three crashes within a minute, counted from when the switch was turned on, it stays as it ended, and is a crash like any other. Until then no notice comes, and each crash is only a line in [Activity](desktop/activity.md).

## Opens into

- [A program that opens another](programs/opens-another.md): jobs that get a window each.
- [Signing in from a program](programs/signing-in.md): how somebody signs in from a terminal.
