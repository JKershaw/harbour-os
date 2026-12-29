Start: node --test test/*.test.js
Packs: node

# Outside: notes

From `canon/harbour-os/controls/outside.md`. `harbour-bridge.mjs` is the file for the AI program,
`connection.js` the desktop's end, `panel.js` the part of Settings, `tools.js` the tool list and the
50 seconds. Neither the part nor
`test/bridge.test.js` needs any package.

## What Starting has to do

As it hands out `harbour-bridge.mjs`, it puts its own address in place of the one `__HARBOUR_ADDRESS__`
in it, such as `https://os.harbour.cat`. **Until it does, the file lets in only `http://localhost`, so
nobody at a public address can connect.** Put in only an address that the server knows is well formed:
it goes inside a quoted string in a program that people run.

## Tried

- `node --test test/*.test.js` (8 s): the real file with `connection.js`, stand-ins for the rest, and the
  address written in as a server would. The desktop's end uses Node's own WebSocket. On 28 December 2026
  it passed 6 of 6, three times, on Node 25.9 in a fresh copy with nothing installed. Not tried on another
  version.
- By hand, the same day: the real file, downloaded with the panel's `curl` command, with the real Controls
  and Permissions, in headless Chromium, from `127.0.0.1` and `localhost`, stand-ins for the other parts.
  Connect, the question, Allow, the tools, Stop it, asking again, `answer`, reload, another address.
- `node test/outside.browser.js` (needs port 47600 free and Playwright): **not run since these changes**,
  Playwright wasn't there.
- Earlier, before these changes: Claude Code 2.1.357, with a scripted model, was let in by the stand-in
  and called a tool in the same turn.
- **Not tried**: beside the real Desktop, Settings, Starting and Files; with a real model; Chrome's
  permission prompt answered by a person; a public `https` address in a real browser; phone and dark since
  these changes; Windows and the PowerShell commands; Safari and Firefox.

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
- **Stop it**: Controls also gives Desktop a `stop` with `using(from)`, which only ends what is running.
  Desktop has to use the one from `label(name, stop)` for an AI from outside, or it stays connected.
- Stop it pressed while the connection is broken can't reach the file, whose `status` then says for up to
  a minute that it tries again. The next Connect asks, as it should.
- The AI hears of a changed tool list after its next action. Controls' list never changes, and parts.md
  offers no way to hear that it did.
- The waiting times are rewritten by action name (`wait`, `run`, `install`), since a `seconds` schema
  can't be shortened reliably by reading its sentence. Controls' wording there is replaced.

## Doesn't work yet

- Nothing known. If Chrome's prompt is closed without an answer, the message can only say that nothing
  answered, and to check the browser's permission.
