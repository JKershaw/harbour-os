Start: NODE_PATH=/opt/node22/lib/node_modules node start.js
Packs: node, storage

# Settings: notes

## What is here

- `index.js`: `create(os)`; `begin()` registers the screen `settings`, the action `change`, and starts `ais.json`.
- `change.js`, `keys.js`, `words.js`: decisions, tested in `settings.test.js`. `github.js` and `sites.js` draw GitHub and Sites; Permissions does the work of both. `ais.js` says how each AI stands and writes `ais.json`; `ai.js` draws "Which AI".
- `screen.js` and one file for each section; `settings.css`. No packages.
- `start.js` runs the tests, loads the part, and runs `settings.browser.js` where Playwright and its Chromium are found; elsewhere it says NOT TRIED, and ends well.
- `screen.js` allows for the window growing from its icon on a phone and tablet when it opens at a heading.

## This workspace

Its sizes, the time of the last save and whether all is saved come from `files.state()`, painted as soon as `files.on` tells, without a wait. The browser's quota is not asked for.

## Guesses about other parts (check these when the parts are put together)

parts.md names these without saying their shape.

- `whatIsIn` and `read`: `files`, `bytes`, `leftBytes` are numbers; `apps` names or a number; `left`, `connect`, `keysIn` lists of texts. parts.md promises no kind and no day from `read`, though copies.md says both are told: they are shown if it gives `kind` and `made`.
- `assistant.ready()`: `service` and `small` say whether each can be used, `why` why the small one can't run. It says nothing about being at work.
- `outside.who()` gives something when an AI is connected.
- `apps.list()`: `signed_in` is a list of setting names and file paths (a name with `/` is a file), or `{ settings, files }`; there may be a `source`. Entries are matched to records by `source` or name.
- `workspaces.list()`: `apps` may be ids, records or a number; `saved` and `opened` anything `new Date()` reads.
- `files.on` tells when `bytes` or `savedBytes` change.
- Removing an app's own secret calls `apps.change(app, { settings: { NAME: '' } })`, then `secrets.remove`.
- `assistant.panel` draws the whole form, with the limit of actions and the small AI's Remove.

## Decided where the pages say nothing

`decided.jsonl` has the newest. From before:

- Where `desktop.layout` isn't there, the View section is left out. View marks what was chosen; on a narrow window the four stand two by two.
- A key shorter than 12 characters is shown as dots only: its first and last four would be most of it.
- Removing a key, deleting a workspace, replacing one and erasing ask first, on the screen.
- **Your projects** opens the Store with `about: 'your-projects'`. **Choose others** is there with a pasted token too.
- After **Disconnect**, the two pages at GitHub where the permission ends stay on the screen until it is connected again.
- `change` with a secret setting (or `GITHUB_TOKEN`) from anybody but the person gives `not_allowed`. `change` with both `look` and `app` is `bad_input`.
- Two workspace names that differ only in capitals count as the same.
- `about` opens at a heading: `workspaces`, `this`, `github`, `sites`, `ais`, `your-projects` (to GitHub) and `accounts`.
- Restart the runtime doesn't ask first. It says what is lost.

## With the finished parts (28 December 2026)

Desktop, Files, Records, Permissions, Apps, Assistant and Outside from `parts/` were loaded together with Settings in headless Chromium, with stand-ins for Runtime, Programs, Controls, Starting and Commands. Settings works with them; where they can't do something yet, it leaves it out:

- Files: no `duplicate` (no button), no `whatIsIn`/`read` (one kind of download, no summary), no `saved`/`whole`/`running` in the list, no `workspace.missing`.
- Starting's server: no `POST /auth/github/narrow`, so `git` gets no key for an account connected on GitHub's page. This is the worst of them.
- Apps: `list()` has no `good_for` or `signed_in`, no `tried()`; the Store never tells `git`'s list of a **Get**, keeps the list of projects for 20 seconds, and doesn't lead to "Which AI". Nor does the Assistant.
- Assistant: no `ready()`. Outside: no `who()`.

What was seen for each line of the pages is in `lines.json` of the job.

## Not tried

- `settings.browser.js` as changed now: Playwright isn't on this computer. Its syntax was checked only. The screen was driven with a throwaway script over the Chrome protocol instead, which isn't kept.
- A real Runtime, Programs, Controls or Commands, so no real `.zip` was made or read, and no AI was asked by **Try it**.
- A real GitHub account or relay traffic.
- A real phone or touch screen (Chromium's imitation only), other browsers, a screen reader.
