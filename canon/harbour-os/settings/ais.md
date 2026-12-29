# Which AI

One place that shows every AI there could be on this computer, and whether it can be used right now. It is a heading in Settings, and the Assistant and the Store lead to it.

| AI | Good for |
| --- | --- |
| The [Assistant](../controls/assistant.md) with a service and a key | using the desktop |
| The [small one](../controls/assistant.md#the-small-one-in-this-browser) in this browser | using the desktop, one or two steps at a time |
| Claude Code, Pi and Kimi Code, from [our list](../apps/list.md) | changing files, taking on jobs, checking somebody else's work |
| [An AI on your own computer](../controls/outside.md) | using the desktop |

- Each has one line that says how it stands, the first of these that fits: "Can't run here", "Not installed", "Not signed in", "In use", or "Ready".
- "In use" means that it is doing something right now: the Assistant is at work, an AI from outside is connected, or a program of that app is running.
- With all but "Ready" and "In use" stands why, in one sentence, and the next step as a button: **Install**, **Sign in**, **Fill in a key** or **Connect**. If nothing can be done about it here, the sentence says that.
- The reason is the one that was found. For the small one it says which is missing: this browser has no WebGPU, or it has it and finds no graphics card.
- **Looking costs nothing.** What is installed comes from the apps. Whether somebody is signed in comes from a setting that has a key, or a file that the program keeps, which our list names for each. Whether it works here comes from [what has been tried](../apps/works-here.md#what-has-been-tried).
- **Try it** asks one that is ready, the Assistant and the small one too, to say one word, says beforehand that this costs a little, and shows what came of it, with the time.

**The Assistant's AI:** which service, which model and which key, in the same form as in the [Assistant](../controls/assistant.md)'s own window, and how many actions one request may take. A key is tried before it is kept, and can be removed.

**Let an AI on this computer in:** how to do it, and who is in now. See [An AI on your own computer](../controls/outside.md).

## For other programs

- `/home/me/.harbour-os/ais.json` holds the same for every program here: `[{ name, command, state, good_for }]`, with `command` as `null` for the first two and the last, and `state` as `cannot`, `missing`, `signed_out`, `ready` or `in_use`, and `good_for` as a list of `desktop`, `files`, `jobs` and `checking`. It holds no key. All of this is firm.
- It is written after each start and whenever something in it changes.
- So Canon and Harbour know which AIs are there, and offer them. Using one is a question between them and the person, who says yes to it there.
- `list` with `ais` gives it to an AI that uses the desktop.
