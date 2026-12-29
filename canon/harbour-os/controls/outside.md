# An AI on your own computer

Lets Claude, or any other AI program that speaks MCP, use the desktop that is open in your browser.

- It goes straight from the AI program to the browser on the same computer. There is no server of ours in between, and nothing between the two passes over the internet. What the AI program reads it sends to whoever runs its AI, as it does with everything else, and the question says so.
- It is one small file, `harbour-bridge.mjs`, that needs only Node. The desktop serves it at `/harbour-bridge.mjs`.
- **Settings** has a part called "Let an AI on this computer in". It shows the two commands to paste, one to download the file and one to add it to Claude Code, and a **Connect** button.

How it works. All of this is firm.

- The AI program starts the file and talks MCP with it over standard input and output. The file listens on `127.0.0.1`, port 47600, for a WebSocket from the desktop, and accepts it only from the address that the file came from, which the server writes into it, or from `http://localhost` with any port.
- When the person presses **Connect**, the desktop connects, and the file shows a code of four digits to both sides: the AI gets it from the tool `status`, and the desktop shows it. That way they know that it is the right one.
- Then the desktop asks its [question](../permissions.md): "Let `NAME` use your desktop? It can see everything here, send it to its own AI service, run commands and get programs from the internet, until you stop it." `NAME` is what the AI program calls itself.
- A box under it says "It may also answer questions for me", and is not ticked. The tool `answer` is there only if it was ticked.
- **The tools** are the actions in the Controls, with the same names, inputs and answers. They come from the desktop, so the file never has to change when the desktop does, and the AI program is told when the list changes.
- The answer comes back as one piece of text, in JSON. One with `ok: false` is marked as an error, except `waiting` and `timed_out`, which mostly say that it is still going on.
- AI programs give up on a tool after a minute, so from outside no action waits longer than 50 seconds, whatever `seconds` says. That is what the descriptions say, and what is used when nothing is given to `install`.
- **Before the desktop is connected** there is only `status`, which says what the person has to do. There it takes `seconds`, and waits that long at most, and no more than 50, for the person.
- It answers as soon as anything has changed: when they press **Connect**, which is when there is a code to tell, and again when they allow it.
- Its answer tells the AI to pass the words on to the person first, and then to call it again with `seconds: 50`. Without that, an AI asks to be let in and ends its turn, and doesn't notice when it is.
- While it is connected, the label at the top of the desktop names it, and has [**Stop it**](arriving.md#the-person-stays-in-charge), which disconnects it. Closing the tab, or ending the AI program, disconnects it too.
- If the connection breaks, the desktop tries again for a minute and doesn't ask again. After that, or after a reload, it does ask.
- Only one AI can be connected at a time, and to one tab. If there are several workspaces, the question says which: "Let `NAME` use your desktop, in the workspace `Garden`?" Opening another one ends the connection. The first tab that presses **Connect** keeps it, also while its question stands. Another one is told that one is connected already, and to press **Disconnect** there first.
- Chrome asks the person whether the page may reach their local network, and the connection waits until they allow it. If they once said no, it fails at once. Settings says so beforehand, and what to do then.

## Between the file and the desktop

Firm. Each message is one piece of JSON text in the WebSocket.

| From | Message | Meaning |
| --- | --- | --- |
| file | `{ "hello": "harbour-bridge", "version": 1, "ai": NAME, "code": "1234" }` | The first thing it says. If the AI program hasn't said its name yet, it waits for it |
| desktop | `{ "allowed": true, "tools": [ { "name", "description", "input" } ] }` | The person said yes. `input` is a JSON Schema. Sent again when the list changes |
| desktop | `{ "allowed": false }` | The person said "Not now", or disconnected. The file goes back to `status` alone, and waits for another connection |
| file | `{ "id": 7, "do": NAME, "input": { } }` | The AI wants something done |
| desktop | `{ "id": 7, "answer": { "ok": true } }` | What came of it, in any order |
| file | `{ "cancel": 7 }` | The AI doesn't want it any more |

- If the port is taken, the file says in `status` which program probably has it: another AI program that uses the bridge. It tries again every five seconds.
- `status` says in one sentence where things stand: nobody has connected, the person is being asked, connected, or refused. Once connected, it is the desktop's own `status` and has the same facts.
- An action that is waiting when the connection breaks gets an answer that says so. Nothing is left hanging.
- The file prints nothing on standard output but MCP. What a person could want to know goes to standard error.
