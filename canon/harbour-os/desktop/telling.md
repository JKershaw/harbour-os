# Telling you things

How the desktop says that something happened, or that it needs an answer.

- **Notices** appear at the top right, 360px wide, one under the other. A notice that only informs goes away after 8 seconds. One about a failure, or with a button, stays until it is dismissed, or until all that it is about has been closed. At most six are there at once: the oldest goes for a seventh, and stands in [Activity](activity.md) like all of them.
- The one that offers to open an app that has just been installed goes once the app is open, in whatever way, so that it never lies over it, and also when the app is uninstalled again.
- **A crash** shows in the window's title bar, in the line under its terminal, in the dock, and in a notice with the last five lines the program printed and a **Start again** button. When several crash at nearly the same time, one notice names them all and leads to [Activity](activity.md), where each has its lines and its button. All four agree, because all four read the program's record.
- It names what crashed by its window's title, so it says "node boom.js crashed" and not "Terminal crashed".
- One that [starts again by itself](../programs.md#by-itself-again) is told only after the third time.
- Something the person stopped never looks like a crash.
- **An error inside a page** puts a small red mark with a number in the title bar of its window. Pressing it shows the errors under the page, newest first, each with its message, where it happened and how many times. Loading the page again clears them. There is no notice, because many pages log errors and work all the same.
- Failures are named in words where they can be: "There is no command called `foo`", "Port 3000 is already in use". Otherwise the exit code and the last lines have to do.
- **A question** shows in the window it is about, over the terminal, and as an amber dot in the dock. If it isn't about a window, it shows as a panel. It names who is asking and what for in one sentence, with **Allow** and **Not now**, or **Connect GitHub** where that comes first.
- A question waits as long as it takes. It is never a notice that goes away. It never takes the keyboard by surprise, so that somebody who is typing can't say yes by accident.
- What has happened can be read later in [Activity](activity.md).
- While an AI or a script is using the desktop, and for 5 seconds after, a small label at the top says who it is, with **Stop it**, and the window it is using has a teal outline.
