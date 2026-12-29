# Settings: notes

## What is here

- `index.js`: `create(os)`; `begin()` registers the screen `settings` and the action `change`.
- `change.js`, `keys.js`, `words.js`: decisions, tested in `settings.test.js`. `github.js` draws the GitHub account, and Permissions does the work.
- `screen.js` and one file for each section; `settings.css`. No packages.
- `settings.browser.js` tries the screen against `test/stand-in.js` (`node settings.browser.js FOLDER` saves screenshots).

## Guesses about other parts (check these when the parts are put together)

The pages don't say these, so each could fail when joined.

- `files.workspaces.download()`: if it gives a Blob (or `{ blob, name }`), Settings saves it. If it gives nothing, Files is taken to have saved it. If it does both, the person gets two files.
- `bringBack(blob, { instead })`: "in place of this one" passes the open workspace's `id`. "Into a new one" leaves `instead` out.
- `onStage`: a sentence, a sentence with `done` and `total`, or `{ stage|text, done, total }`.
- `workspaces.list()`: `apps` may be ids, records or a number; `opened` anything `new Date()` reads.
- Files does the stopping and saving in `open`, `make` and `bringBack`, and lets go of other tabs in `erase`. Settings does not call `stopAll`: a second call could forget which programs were running. After `erase` it loads `/`.
- Files should drop a deleted workspace's secrets. Settings calls `secrets.drop(id)` too, which does no harm twice.
- Removing an app's own secret calls `apps.change(app, { settings: { NAME: '' } })`, then `secrets.remove`. `''` is taken to mean "take it out".
- `assistant.panel` draws the whole form, with the limit of actions, the small AI's size and its Remove. `outside.panel` draws its own. Settings adds only the headings. It reads the keys again when a panel changes.
- `desktop.screen`'s element has a definite height. The screen scrolls inside it.

## Decided where the pages say nothing

- A key shorter than 12 characters is shown as dots only: its first and last four would be most of it.
- Removing a key, deleting a workspace, replacing one and erasing ask first, on the screen.
- Turning the Terminal switch on asks the Permissions question; turning it off takes the answer back.
- Nothing is kept here any more. Whose the GitHub account is, Permissions knows. The old `harbour-os-3-settings` is removed.
- While GitHub's page is open, “only sign in” is offered, for somebody who chose the projects on another computer: GitHub's page may not lead back then.
- **Your projects** opens the Store with `about: 'your-projects'`, which parts.md doesn't have. The Store knows it.
- **Choose others** is there with a pasted token too, and then replaces it by signing in.
- After **Disconnect**, the two pages at GitHub where the permission ends stay on the screen until it is connected again.
- `change` with a secret setting (or `GITHUB_TOKEN`) from anybody but the person gives `not_allowed`, because "no action reads or sets a secret". **The Store** can still use `change` for the person's own clicks.
- `change` with both `look` and `app` is `bad_input`.
- Two workspace names that differ only in capitals count as the same.
- `about: 'workspaces'` opens at that section; `'accounts'` and `'github'` work too.
- Restart the runtime doesn't ask first. It says what is lost.

## In the pages

- Nothing contradictory found. Not said: what `download` gives, what `instead` is, how a secret setting is taken away, and who draws the small AI's size and Remove.

## Not tried

- With the real other parts: everything above ran against stand-ins, including a stand-in for the desktop's styles.
- With a real GitHub account. The tests pretend GitHub's answers.
- On a real phone or touch screen (Chromium's imitation only), in other browsers, or with a screen reader.
