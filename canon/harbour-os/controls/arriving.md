# An AI that arrives

Somebody opens this computer who can't see it, or sees it for the first time: an AI in a browser, a script, a program that reads the page. It finds the entrance that was made for it, and gets no more rights by that than it had.

All of this is firm, except for the wording.

## The first lines

- The page's own text begins, before anything has loaded, with a section called "For AIs" that takes no room on the screen. It has three sentences: "This is a computer in a browser tab, for people and for AIs. In this page, `harbour.actions` lists what can be done and `await harbour.do('about')` gives a short account. More is at /llms.txt."
- It is in what a browser gives to a screen reader, because many AIs read a page that way. Whoever listens can skip it as one section.
- `GET /llms.txt` says in at most 60 lines what this is, how to use the actions with three examples, what is for the person alone, how to let in an AI from the person's own computer, and where to read [what works here](../apps/works-here.md).
- The answer to `GET /` has the header `Link: </llms.txt>; rel="help"`.

## The short account

- `about` answers `{ text, workspace, saved_at, apps, windows, running, waiting, for_you, for_the_person }`, and `text` says the same in at most ten lines.
- `workspace` is its name, and `saved_at` when it was last saved, in milliseconds. `apps`, `windows` and `running` are lists of `{ id, name }`, and `waiting` is a list of the questions' sentences.
- It says which workspace this is and that it lives in this browser alone, which apps are there, what is open and what is running, when it was last saved, and what waits for the person.
- It says whether the tab can be closed now, as [Files](../files.md) does. While the workspace is open in another tab, or something else has to be decided first, it says that and nothing about apps and windows, with what can be chosen.
- `for_you` lists the actions that whoever asks may use without a question, and `for_the_person` has one sentence for each thing that only the person can do.
- It ends with the two actions that an AI most often needs next: `look`, and `run` for a command.

## An AI in the browser itself

Some browsers have an AI of their own that can't run scripts in a page, but can use the tools that a page offers it. That is called [WebMCP](https://developer.chrome.com/docs/ai/webmcp/imperative-api).

- Where the browser has `document.modelContext`, each action is registered there as a tool with `registerTool`, with the same name, the same description, the same input and the same answers as in `harbour.actions`. There is one list, and the tools are made from it.
- A tool does what `harbour.do` does for a script, with the same rules: what is for the person stays with the person, questions are asked as always, the label names it, and **Stop it** ends it.
- They are there as soon as the desktop is, and an action that comes or goes later comes or goes there too. What only reads is marked as such.
- Where the browser doesn't have it, or refuses, nothing changes and nothing is said.

## One that can only press what it sees

- No two buttons that do different things have the same name for a screen reader. A window's buttons name their window: "Close Store", "Minimise Notes". Two buttons for the same app name what they belong to: "Open Canon", and "Open the project Bakery in Canon". A question's have its first sentence: "Allow: Install Marp from npm?"
- What is written on a button comes first in its name: "Start again: Terminal", "Delete it: Garden", "Esc: Terminal 2". One with only a picture has the words of the line above, such as "Close Store". So somebody who speaks to their computer can say what they read.
- Windows with the same title are counted, in the order in which they were opened: "Close Terminal 2".
- Everything that can be pressed is a real button, link or field with a name, also what is only shown while the pointer is near.
- What changed after a press is said in a line that screen readers hear.

## The person stays in charge

- Everything that it does can be seen on the desktop while it happens, and stands in [Activity](../desktop/activity.md).
- What the person does [goes first](actions.md#rules).
- [The label](../desktop/telling.md) that says who is using the desktop has **Stop it**, for every AI and script. An AI from outside is disconnected by it, and has to ask again. The Assistant ends its answer, as with its own **Stop**, and does nothing more until the person writes to it. The actions of a script answer `not_allowed` until the page is loaded again.
