# Records

The fields that a program finds in each thing, for whoever builds a part or writes a script. All of this is firm.

## An app's record

| Fact | Who decides it |
| --- | --- |
| `id`, `name`, `icon`, `about`, `version`, `source` | the maker |
| `start`: `command`, `args` (a list), `folder`, and `env`, names and values that its programs always get | the maker, or our list |
| `width`, `height`, `sites` and `wants`, its list of settings: what it [says about itself](../apps.md#what-an-app-can-say-about-itself) | the maker |
| `settings`: names and values given to its programs. A secret one is only `{ secret: true }` | the person |
| `extraArgs`: words added after `args` | the person |
| `allowed`: what the person has said yes to, each `{ id, text }`, such as `github` with "Your GitHub account" | the person |
| `again`: whether it is [started again](../programs.md#by-itself-again) when it crashes | the person |
| `hands_out`: where [its files](../apps/handing-out.md) go: `device`, `ask` or the path of a folder. `device` if it isn't there | the person |
| `first`: the [commands](../apps.md#its-commands-work-in-terminal) that start this app although another one brings them too | the person |
| `serves`: whether it served a page the last time it ran | Harbour OS, by watching |

- **An uninstalled app** has no record. If its data was kept, its `settings`, `extraArgs` and version are kept in a value called `app:ID`, its secrets stay where secrets are, and all of it is there when it is installed again.
- Installing or updating an app replaces the maker's facts and leaves the others alone.
- How to start an app is never kept as a line of shell text, and never includes installing it, unless the start script of the folder itself does.

## A program's record

| Fact | Meaning |
| --- | --- |
| `id` | Never used again, not even after a reload |
| `app` | The `id` of its app. This never gets lost, whichever way the program was started |
| `title` | What its terminal is called, once the shell or the program has set one |
| `opened` | Only when [another program opened it](../programs/opens-another.md): `page` if it is there to show a web page, as with `open`, and otherwise `terminal` |
| `state` | One of the states below |
| `asked` | Whether somebody asked for it to end |
| `since` | When it entered that state |
| `exit` | Its exit code, once it has ended |
| `why` | One sentence, when something went wrong |
| `not_fetched` | `true` if it never started because its app's packages couldn't be fetched. Its button is then **Try again** and not **Start again**, and does the same |
| `pages` | What it is serving now: a list of `port` and `address` |
| `line` | The line that `run` was given, if it was started that way |

| State | Meaning |
| --- | --- |
| `waiting` | It hasn't started, because the person has to answer a question first. One that comes while a program runs changes nothing here: the amber dot comes from the question's `for` |
| `starting` | Asked for, but not alive yet |
| `running` | Alive. It may or may not be serving a page |
| `stopping` | Asked to stop, but still alive |
| `stopped` | Ended because somebody asked, whatever its exit code, or ended by itself with 0 |
| `crashed` | Ended by itself with any other code, or never managed to start |

- A program that another one opened belongs to the app of the one that asked.
- Ctrl+C typed into a program counts as asking it to end if it ends because of it, however long that takes. A program that says it heard it and carries on wasn't ended by it: what it does later counts by itself. Leaving a shell counts as asking too.
- A line that ended while `run` was waiting for it is `stopped` too, whatever its code, because whoever asked has been told. A `grep` that finds nothing is no crash.
- What a program has printed is kept with the program, not with the window. The newest million characters are enough, and they go when its window does, or when Harbour OS is opened again.
- "Alive", "listening on a port" and "its page has loaded" are three different facts. Never report one as another.
- An ended program's record stays in the list until the page is reloaded.
- If it has a window then, it stays longer and comes back as it ended, a crash still being a crash with its code, so that the window can offer to start it again.
- News about one run never changes the record of another run.

## A window's record

| Fact | Meaning |
| --- | --- |
| `id` | Never used again |
| `shows` | `{ program }` for a program's main window, `{ program, port }` for an extra page, or `{ screen, about }` |
| `side` | `terminal` or `page`: which side of a main window is in front |
| `x`, `y`, `width`, `height` | Its place on the desktop when it is neither minimised nor maximised |
| `size` | `normal`, `minimised` or `maximised` |
| `layer` | Higher is nearer the front |
| `loaded` | Whether its page has loaded |
| `errors` | What went wrong inside its page since then, as `look` gives it |

- Every program has one main window, which holds its terminal, and its first page, except where [Programs](../programs.md#whose-page-is-it) says otherwise. Closing that window stops the program. Minimising it doesn't.
- An extra page has a window with no terminal. Closing it stops nothing.
- When a program ends, its main window stays and shows what it last printed, and its extra pages close.

## A question's record

| Fact | Meaning |
| --- | --- |
| `id` | Never used again |
| `app` | Who is asking: an app's `id`, the source of one that isn't installed yet, or an AI's name |
| `text` | What is asked, in one to three sentences. The first one is the question |
| `for` | The program that is waiting, if there is one |
| `box` | The words beside a box to tick, if there is one |
| `ticked` | Whether that box is ticked |
| `connect` | True if GitHub has to be connected first. Then its first button is **Connect GitHub** in place of **Allow** |
