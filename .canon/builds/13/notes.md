# Outside: notes

From `canon/harbour-os/controls/outside.md`. `harbour-bridge.mjs` is the file for the AI program,
`connection.js` the desktop's end, `panel.js` the part of Settings, `tools.js` the tool list and the
50 seconds. No packages.

## Tried

- `node --test test/bridge.test.js` (7 s): the real file with `connection.js`, stand-ins for the rest.
- `node test/outside.browser.js` (needs port 47600 free): the panel in Chromium, from `localhost` and
  from a made-up `https://os.harbour.cat`, light and dark, large and phone. `SHOTS=folder` saves pictures.
- By hand: Claude Code 2.1.357, with a scripted model in place of the real one, ran status, was let in
  by the stand-in, and called a tool in the same turn.
- **Not tried**: beside the real Controls, Permissions, Desktop and Settings; with a real model; Chrome's
  permission prompt answered by a person; Windows and the PowerShell commands; Safari and Firefox.

## Decided where the pages are silent

- **The code on the desktop.** The question's words are firm and have no room for it, so it is large in
  Settings and also in a notice beside the question ("Don't connect" button). The notice is removed
  after the answer if `desktop.notice` gives a function that does that; parts.md doesn't say it does.
  If it doesn't, the person has to dismiss it.
- The code stays the same while the file runs, until "Not now" or Disconnect. After a break, the desktop
  lets the AI back without asking only if both name and code match, so a restarted or different AI
  program is asked about.
- The file ends the connection with close code 4000 when the AI program ends (no retrying), 4001 to a
  second tab while one is connected, and 4002 to a tab not yet let in when a newer one presses Connect.
  A browser's own 1001 means the tab was closed or reloaded. These aren't messages, so the table holds.
- The file also gives up on a call after 55 s with `timed_out` (an action can be stuck behind others).
- The first `status` answers at once even with `seconds`, so the AI can tell the person what to do
  before it waits. Later ones wait until something has changed since the last answer.
- The connected `status` also has `connected`, and a `message` naming the tools, because Claude Code
  only loads a tool's description when it looks for it.
- The AI's name is its MCP `title`, else `name`, at most 60 characters.
- Connect, Cancel and Disconnect in Settings are `data-person`.
- The commands put the file in the home folder and add it for every project (`--scope user`).

## Wrong, missing or impossible in the pages

- "The question before letting it in says" that it can get packages with `npx` (permissions.md). The
  quoted question only says "run commands". I kept the quoted words.
- "`answer` is there only if the box was ticked": Outside leaves it out of the list, but Controls still
  has to refuse it by `from.mayAnswer`.
- Only `localhost` and `os.harbour.cat` are let in, so a desktop opened at `127.0.0.1` or hosted
  elsewhere can't connect. The panel says so.
- The waiting times are rewritten by action name (`wait`, `run`, `install`), since a `seconds` schema
  can't be shortened reliably by reading its sentence. Controls' wording there is replaced.

## Doesn't work yet

- Nothing known. If Chrome's prompt is closed without an answer, the message can only say that nothing
  answered, and to check the browser's permission.
