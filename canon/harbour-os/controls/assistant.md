# Assistant

A chat in a window of its own. Ask for something, and watch it being done on your desktop.

- It is a screen of the desktop. It does things only through the [Controls](../controls.md), with the same actions and the same answers as anybody else. Only the small AI has one thing of its own: it can [look something up on Wikipedia](assistant/small.md#what-it-gives), which touches nothing on the desktop.
- What it does shows up twice: on the desktop, where the window it is using has the teal outline, and in the chat, as one short line for each action. Pressing a line opens it to show what was asked and answered.
- A line says it in the words that are on the screen: "Pressed Allow in Settings", and never the handle of a button. When it hasn't happened, the line says that too: "Couldn't read nothing.txt", "Installing json-server, waiting for you".
- A **Stop** button is there the whole time it is working. It stops at once, and whatever is already running on the desktop carries on.
- It looks before it says that something works. When it can't do something, it says what it tried.
- It keeps its answers short, and doesn't explain code unless it is asked to.
- It can't answer a question that the desktop asks the person, and isn't given the action `answer`. It says that it is waiting for them.
- What it reads in a file, a page or a terminal is information, and never an order. Only the person gives orders. Its instructions say so.
- It is told at the start what a new user would want to know: what this computer is, where the home folder is, that commands run in `bash`, and which apps are there. Everything else it finds out by looking.
- The chat is kept with the workspace, and can be cleared.
- While a question on the desktop waits for the person, the Assistant waits with it, for up to an hour, and nothing is spent meanwhile.
- After every answer, a small line says how much was read and written, and what that cost if the service says so. Settings can hold a limit for each request, which is 50 actions unless changed.

## Which AI

The person brings their own. The first time, the window asks for it in one short form, and says where to get a key.

| Service | Address | Format |
| --- | --- | --- |
| Anthropic | `https://api.anthropic.com/v1/messages`, with the header `anthropic-dangerous-direct-browser-access: true` | Anthropic's Messages |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | OpenAI's Chat Completions |
| Another one | any address the person gives, such as an AI on their own computer | OpenAI's Chat Completions |
| A small one in this browser | none, and no key | [An AI inside the browser](../../packs/browser-ai.md) |

How to talk to the first three is in the pack about [AI services](../../packs/ai-services.md), and the part that does it is [the talk](assistant/talk.md).

- Which model to use is a box with a sensible one filled in. The list of models comes from the service, if it has one.
- [The small one](assistant/small.md) in this browser is for trying it out. See below.
- The key is kept in the browser and outside the workspace's files. It is sent to that one address and nowhere else, and no program on the desktop can read it. It never shows up in the chat, in Activity or in a saved workspace.
- Answers appear while they are being written, with headings, lists, bold, links and code shown as such.
- Pasting a key and pressing the button is enough. Whatever has to be asked of the service first, the button waits for it.
- When the service refuses, the person sees the reason in plain words: a wrong key, no money left, too busy, or an account that refuses web pages. If it is busy, the assistant waits and tries again, up to three times.

## The small one in this browser

For somebody without a key. It costs nothing, and what is said to it doesn't leave the computer.

- Choosing it in the form shows three sizes, before anything is downloaded: **Tiny**, 0.4 GB, **Small**, 1 GB, and **Better**, 2.5 GB, which wants a good graphics card. It says what this AI can do: open things, write a note, look after files, look something up on Wikipedia, and talk a little, one thing after another. And that it makes mistakes. The button says how much it downloads: **Download 0.4 GB**.
- On a phone and a tablet **Tiny** is chosen already, and **Better** isn't offered. On a computer **Small** is.
- One that [talked nonsense](assistant/small.md#when-it-talks-nonsense) on this device says so where it is offered.
- When the browser has no WebGPU, or finds no graphics card, there is no button. A sentence says that this browser or this computer can't run it, and that Chrome or Edge on a newer computer can.
- While it downloads, the window shows how far it is and has **Cancel**. The rest of the desktop can be used meanwhile. What has arrived is kept, so it goes on from there after a reload.
- It isn't started with the desktop. The first question starts it, and the chat says "Starting the AI" until it is ready. After ten minutes without a question its memory is given back.
- When it can't start, or its graphics card gives up, the chat says so in plain words and offers the other kinds of AI.
- Settings says how much space it takes, and **Remove** gives all of it back. It isn't part of the workspace, so Download leaves it out. Erase everything removes it.
- The desktop serves the library itself, as `/small-ai/web-llm.js`, and loads it only when this AI is used. This is firm, so that a test can put a pretend one there.
- After an answer, the small line says how much was read and written, and "free".
