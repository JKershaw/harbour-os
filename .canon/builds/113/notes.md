Start: node --test test/*.test.js
Packs: node

# Outside: notes

From `canon/harbour-os/controls/outside.md`. `harbour-bridge.mjs` is the file for the AI program,
`connection.js` the desktop's end, `panel.js` the part of Settings, `tools.js` the tool list and the
50 seconds. Neither the part nor
`test/bridge.test.js` needs any package.

## Tried

28 December 2026, Node 25.9.

- `node --test test/*.test.js` (10 s): 10 of 10, also with `CloseEvent` taken away, as in Node 22.
  **Node 22 itself was not there.**
- Headless Google Chrome, driven over its debugging protocol: this part's panel and connection, the real file as
  downloaded with the panel's `curl` command, and the finished Controls and Permissions. Stand-ins for Records,
  Desktop (which draws the question), Files, Starting, Programs, Runtime, the server, and
  `commands/for-desktop.js`. A script was the AI program, and a relay on 47600 cut the connection. Connect to
  disconnecting, two tabs (while asked, while in, while broken), waiting times, Stop it, another workspace,
  reload, closing, a crashed tab, the minute of trying again, the end of the AI program, the screen readers'
  button names, and 375 px wide.
- The permission: refused, not yet answered and allowed, with Chrome told to treat the page as a public one.
  Headless Chrome has nobody to answer its prompt.
- `node test/outside.browser.js`: **not run**, Playwright wasn't there. The button name that it looks for has
  changed, and the test with it.
- **Not tried**: a real AI program or model, `claude mcp add`; the real Desktop, Settings, Starting and Files;
  Chrome's prompt answered by a person; a public `https` address; Windows and PowerShell; Safari and Firefox.

## Decided where the pages are silent

- **The code on the desktop.** The question's words are firm and have no room for it, so it is large in
  Settings and also in a notice beside the question, with a "Don't connect" button that only the person can
  press. The notice goes once the question is answered.
- The code stays the same while the file runs, until "Not now" or Disconnect. After a break, the desktop
  lets the AI back without asking only if both name and code match, so a restarted or different AI
  program is asked about.
- The file ends the connection with close code 4000 when the AI program ends (no retrying), and 4001 to any
  other tab while one has it: connected, being asked, or not yet asked. A browser's own 1001 means the tab was
  closed or reloaded. These aren't messages, so the table holds.
- The desktop puts `?tab=…`, new at each load, on the address that it connects to. So the file keeps the place
  of a tab whose connection broke for the minute, and lets the same tab back in place of its old connection.
  If that tab is closed while broken, another one is refused until the minute is over.
- The first tab's button says **Disconnect** as soon as the file is its own, since that is what the other tab
  is told to press there.
- For screen readers the buttons are "Connect an AI on this computer" and "Disconnect NAME" (GitHub in Settings
  has a Disconnect too), and a press on Copy is said in a line of its own.
- The file also gives up on a call after 55 s with `timed_out` (an action can be stuck behind others).
- The first `status` answers at once even with `seconds`, so the AI can tell the person what to do
  before it waits. Later ones wait until something has changed since the last answer.
- `outside.who()` is the name that the label shows, also while reconnecting, and `null` otherwise.
  Nothing tells Settings when it changes: parts.md gives `outside` no `on`.
- The connected `status` also has `connected`, and a `message` naming the tools, because Claude Code
  only loads a tool's description when it looks for it.
- The AI's name is its MCP `title`, else `name`, at most 60 characters.
- Connect, Cancel and Disconnect in Settings are `data-person`.
- The commands put the file in the home folder and add it for every project (`--scope user`).

## Wrong, missing or impossible in the pages

- "`answer` is there only if the box was ticked": Outside leaves it out of the list, but Controls still
  has to refuse it by `from.mayAnswer`.
- **Stop it** reaches this part twice: the label's `stop`, and `from.onStop` from Controls. Both disconnect.
  An `onStop` from an earlier connection does nothing to a later one.
- Disconnecting while the connection is broken: the desktop connects once more, only to tell the same AI. If
  it can't get through, the file's `status` says for up to a minute that it tries again.
- The AI hears of a changed tool list after its next action. Controls' list never changes, and parts.md
  offers no way to hear that it did.
- The waiting times are rewritten by action name (`wait`, `run`, `install`), since a `seconds` schema
  can't be shortened reliably by reading its sentence. Controls' wording there is replaced.

## Doesn't work yet

- Nothing known. If Chrome's prompt is closed without an answer, the message can only say that nothing
  answered, and to check the browser's permission.
