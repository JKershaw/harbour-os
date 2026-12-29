Start: NODE_PATH=/opt/node22/lib/node_modules node start.js
Packs: node, storage

# Settings: notes

## What is here

- `index.js`: `create(os)`; `begin()` registers the screen `settings` and the action `change`.
- `change.js`, `keys.js`, `words.js`: decisions, tested in `settings.test.js`. `view.js` is the View choice, which asks and sets `desktop.layout`. `github.js` draws the GitHub account, and `sites.js` the choice and the lists of Sites; Permissions does the work of both.
- `screen.js` and one file for each section; `settings.css`. No packages.
- `start.js` runs the tests, loads the part, and runs the browser try where Playwright and its Chromium are found; elsewhere it says NOT TRIED, and ends well. `node --test settings.test.js` runs the tests. `settings.browser.js` (needs Playwright) tries the screen against `test/stand-in.js` (`node settings.browser.js FOLDER` saves screenshots).

- `screen.js` allows for the window growing from its icon on a phone and tablet when it opens at a heading.

## This workspace

Its sizes, the time of the last save and whether all is saved come from `files.state()`, painted as soon as `files.on` tells, without a wait. The sentences are `sizes` and `savedness` in `words.js`. The browser's quota is not asked for. The test stand-in has `files.pretend(...)`.

## Guesses about other parts (check these when the parts are put together)

The pages don't say these, so each could fail when joined.

- `files.on` tells when `bytes` or `savedBytes` change, not only when `saved` does.
- `files.workspaces.download()`: if it gives a Blob (or `{ blob, name }`), Settings saves it. If it gives nothing, Files is taken to have saved it. If it does both, the person gets two files.
- `bringBack(blob, { instead })`: "in place of this one" passes `true`, as parts.md says. "Into a new one" leaves `instead` out.
- `onStage`: a sentence, a sentence with `done` and `total`, or `{ stage|text, done, total }`.
- `workspaces.list()`: `apps` may be ids, records or a number; `opened` anything `new Date()` reads.
- Files does the stopping and saving in `open`, `make` and `bringBack`, and lets go of other tabs in `erase`. Settings does not call `stopAll`: a second call could forget which programs were running. After `erase` it loads `/`.
- Files should drop a deleted workspace's secrets. Settings calls `secrets.drop(id)` too, which does no harm twice.
- Removing an app's own secret calls `apps.change(app, { settings: { NAME: '' } })`, then `secrets.remove`. `''` is taken to mean "take it out".
- `assistant.panel` draws the whole form, with the limit of actions, the small AI's size and its Remove. `outside.panel` draws its own. Settings adds only the headings. It reads the keys again when a panel changes.
- `desktop.screen`'s element has a definite height. The screen scrolls inside it.

## Decided where the pages say nothing

- Where `desktop.layout` isn't there, the View section is left out, so that the rest of Settings still draws.
- View marks what was chosen. With Automatic it doesn't say which view that gives now.
- On a narrow window the four views stand two by two.
- A key shorter than 12 characters is shown as dots only: its first and last four would be most of it.
- Removing a key, deleting a workspace, replacing one and erasing ask first, on the screen.
- Turning the Terminal switch on asks the Permissions question; turning it off takes the answer back.
- Nothing is kept here any more. Whose the GitHub account is, Permissions knows. The old `harbour-os-3-settings` is removed.
- While GitHub's page is open, “only sign in” is offered, for somebody who chose the projects on another computer: GitHub's page may not lead back then.
- **Your projects** opens the Store with `about: 'your-projects'`. The Store knows it.
- **Choose others** is there with a pasted token too, and then replaces it by signing in.
- After **Disconnect**, the two pages at GitHub where the permission ends stay on the screen until it is connected again.
- `change` with a secret setting (or `GITHUB_TOKEN`) from anybody but the person gives `not_allowed`, because "no action reads or sets a secret". **The Store** can still use `change` for the person's own clicks.
- `change` with both `look` and `app` is `bad_input`.
- Two workspace names that differ only in capitals count as the same.
- `about: 'workspaces'` opens at that section; `'this'`, `'accounts'`, `'github'` and `'your-projects'` (the last two go to Accounts and keys) work too.
- Restart the runtime doesn't ask first. It says what is lost.

## In the pages

- Nothing contradictory found. Not said: what `download` gives, what `instead` is, how a secret setting is taken away, and who draws the small AI's size and Remove.

## With the real parts

Tried on 27 December 2026 with a throwaway harness (not kept): the real Permissions, Desktop, Apps, Assistant and Outside, and Starting's server code for `/auth/github/` and `/relay/`, with a pretend GitHub; stand-ins for Records, Controls, Files, Programs, Runtime, Starting's page side and `commands/for-desktop.js`. Starting's `try/start.js` needs top files (`build.js`, `server.js`) that are not in `parts/`, so it was not used. What it showed is in `lines.json`.

That was before "This workspace" changed. What it showed is no longer in `lines.json`.

Where those parts are behind the pages, and Settings can't make up for it:

- `files/` gives `saved`, `why`, `at` and `typed` from `state()`, but no `bytes`, `savedBytes`, `waits` or `unsaved`, and never says `without packages`. Until it does, "This workspace" says that the sizes aren't known.
- `permissions/account.js` and `starting/github.js` still begin with GitHub's choosing page the first time. On a second device nothing happens. Settings' “only sign in” link is the way past it; take it out once they sign in first.
- `starting/relay.js` answers `/relay/word` without `owner`, so the owner is told that only the owner reaches other sites.
- `apps` has no `list()` or `relay.json`, and its `sites` are plain names, so the first list starts empty.
- `apps/projects.js` keeps the list of projects for 20 seconds, so right after **Choose others** it can be the old one.

## Tried after "This workspace" changed

`node start.js` passes its tests and says NOT TRIED: Playwright wasn't on that computer, so `settings.browser.js`, with its new lines for this section, has not been run. The screen was used instead in a headless Chromium by a throwaway driver, with the stand-ins.

## Not tried

- With a real Files, Programs, Runtime, Records, Controls or Commands.
- With a real GitHub account or relay traffic. No bytes went through the relay.
- On a real phone or touch screen (Chromium's imitation only), in other browsers, or with a screen reader.
