Start: node test/stand-in/open.cjs
Packs: node, storage

# Notes on Apps

## How it is laid out

- `index.js` is what the others see. `install.js` does the installing, `start.js` and `facts.js` decide how something starts, `builtin.js` is `setUp()`, `store.js` and `store-app.js` are the screen, `list.js` is our own list, and `relay.json` the hosts on it that refuse web pages (a test compares the two). `list()` in `index.js` gives it to whoever needs the sites. `commands.js` writes the apps' commands for Terminal, `tried.json` and `tried.js` are what has been tried and how that is said, `works-here.js` is that page, `try.js` writes `tried.json`, `tgz.js` fetches or reads a package file, `projects.js` knows the person's projects on GitHub, and `store-projects.js` draws them. `line.js` is the line of the Store that says to screen readers what a press changed, and counts apps and jobs of one name.
- `keep.js` makes an app of a program from a terminal, and `keep-form.js` is its form.
- `work.js` holds a small Node program as text. It runs inside the runtime and does what can't be done from the page: npm, git, moving and counting files.
- An app's folder has `.harbour-app/app.json` (what the maker decides) and `.harbour-app/code.txt` (the paths of its code). Everything else in it is data.
- Installing happens in `/home/me/apps/.installing-ID` and is moved into place at the end. The old code waits in `.old-ID` until that has worked. `setUp()` puts right what a closed tab interrupted.

## Tests

`node --test test/*.test.js` takes a second. `node --test test/doom.browser.js` installs the real package from npm, with the stand-ins. `node --test test/NAME.browser.js` uses the real runtime, after `npm run build`, and the internet, up to about 45 seconds each. They need Runtime in a folder `runtime` beside this one.

`node test/stand-in/open.cjs` serves the Store beside stand-ins for the other parts, at `http://localhost:3300/`, or at `PORT`. It always uses `test/stand-in/here.cjs` in the place of Runtime, which needs only Node, npm, git and bash (tried on Linux only):

- **Programs run on this computer, as whoever started it.** Nothing shuts them in, so what is installed there, and its install scripts, can reach whatever that person can. Use it only with packages you would run anyway.
- `/home/me` is a new temporary folder, deleted on Ctrl+C. The Store shows its real path.
- There is no real terminal, so a program that needs one won't behave. Ports are this computer's, from 4001.

## Decided, because the pages leave it open

- **Update** is the action `install` with the same source. If that version is here already, nothing happens. An app that is running is stopped for it and started again, and its page says so before.
- `install` answers `{ app: ID }`. An outside AI that stopped waiting is told the result once, the next time it asks for the same source.
- An npm package goes into `node_modules` of a small folder of our own. A GitHub version is `1.0.0+abc1234`, with the commit. A single file's version is the start of its hash.
- A project from GitHub or a folder is built with its `build` script only if the file that starts it is missing, or if it starts with something like `next start`.
- One install, uninstall or count of room at a time, because of memory.
- Settings kept after uninstalling are in the value `kept-apps`, and go back when the same source is installed again. What the app was allowed isn't kept.
- What was dropped in is copied to `/home/me/apps/.dropped` and deleted again after installing. Dropping something with the same name updates the app.
- An app installed from its own folder in `/home/me/apps`: only its `node_modules` counts as code, so uninstalling never deletes what somebody wrote there.
- Also accepted: a folder with only an `index.html`, single `.js`, `.mjs`, `.cjs` and `.ts` files, and `github:OWNER/PROJECT#BRANCH`.
- Typing one plain word searches, with the exact name first, and doesn't install at once.
- **Sheep, Notes, Hello and Doom** can be uninstalled. Which are gone is in the workspace's value `gone-apps`. One whose folder has vanished without that, as after `rm -rf`, counts as gone too, unless no files came back at all. They come back with the source `built-in:hello`, `built-in:sheep`, `built-in:notes` or `built-in:doom`, which `install` takes besides the forms in controls.md, and without a question. Terminal can't go.
- Somebody may have had an app or a folder called `notes` before Notes came. Theirs stays, and ours doesn't come. The Store then offers it, and says that the other has to be renamed first.
- What the person changes or deletes in Hello, Sheep or Notes stays so until we ship another version, which writes all of its files again.
- Example files, and what the one-time command makes, count as data.

- **A package file (`.tgz`) by its address** counts as a package from npm: only `bin` and `start`, no building. Its version is that of its package.json and the start of its hash, `0.1.0+91dcb0f`, because the file can change and keep its number. The file stays in the app's folder as `package.tgz`, so that npm goes on working there. Its source in the record is the address itself.
- **It asks first**, like npm and GitHub, naming the host, although permissions.md names only those two. It is a stranger's program all the same.
- A library in a `.tgz` is added to a project with `curl` and `npm install ./package.tgz`, because npm can't fetch it here.
- **Your projects** stand between what is installed and our own list. **Get** clones beside the apps and gives the folder its name when all is there, so nothing half fetched is left. How far it is, is how much has come: nobody says how much there will be.
- Whether a project can be started is asked of GitHub only for those in sight.
- “Fetched” means that `.git/config` there names that project. Anything else of that name is only opened.
- After **Get**, a project with a folder `canon` brings the Store to the front instead of opening Files, wherever the person had gone meanwhile. If they had closed the Store, it opens at **Your projects**. **Open in Canon** stands out for as long as the project is there, not only right after **Get**.
- **Open in Canon** goes to the window that is open for that project already. If the person has gone to another project inside it, it shows that one.
- Where installing fails for want of the account, **Connect GitHub** stands beside it, and installing goes on by itself.
- `setUp()` takes name, words, sites and settings of an app on our list from the list, so that Claude Code installed earlier stops needing a key too.

- The menu behind the three dots and the question before uninstalling are Desktop's, so that they are the same everywhere. Apps gives it `newer(id)`, asked at most every ten minutes, and `room(id)`, in words. What a page says about data outside its folder stands under **Version and room**.
- When an app goes while its page is open, the Store goes back to its list.
- Whoever presses **Install** or **Update** gets a notice at the end, also with the Store open.

- **Data outside the folder** (`places.js`) is looked for by name whenever it is counted or deleted, so there is no list to keep. A name is the app's id or name, its package without the `@owner/`, or a command of it, alone or with an ending, such as `.claude.json`. `.npm`, `.config` and others that belong to everybody are never an app's. The app's page and the question ask the same function, `roomOf`. Settings counts only the whole workspace.
- Deleting looks again after 0.4 seconds, in case something was still writing. What is left then is named in the answer, and nobody is told that all is deleted.
- **The groups** (`groups` in `list.js`) hold the names of what is in them. The chosen one is remembered for the window, also while it shows an app's page, and goes with it. While a search is shown, the groups stay below it.
- Some notes on an app's page show only with a relay, or only without one (`relay`, `noRelay`). Until the server has answered, neither is there.
- **Pi** and **Kimi Code** were installed and started here without a key, on a phone screen and in a large window. Kimi's platform moved: `platform.moonshot.ai` leads to `platform.kimi.ai` now.
- **On our list, tried here** goes by the beginnings of words, in the name first and then in what it says about itself. Words of one or two letters don't count, unless there are no others.
- A project of one's own that is installed and also fetched has **Open** for the app and **Open in Files** for its folder, so that no two buttons are called the same.
- An app on our list can be `pageless`, as Claude Code is: `setUp()` takes back a `serves` that its sign-in may once have given it. That wasn't tried with such a workspace. The field is otherwise written by Programs alone.

- **Kimi Code** signs in from two buttons (`signIns` in `list.js`), which use the action `open` with `args` and `new`. `before` is what an entry says before it is installed. What else was decided is in `decided.jsonl`.
- An app's record keeps `sites` as declared: names, or `{ host, relay: true }`. `hostsOf` gives the names.

## Doom

- It is `doom` in `list.js`, apart from `list`, because it isn't there from the start. `install` with `built-in:doom` goes through the installer like a download, so it has a line that says what is happening, Cancel and Try again.
- **Its folder is made elsewhere** (parts.md: a part of its own). Apps takes it from the desktop's server at `/doom-app/`, with a `files.json`, as it takes Sheep and Notes. Its `package.json` has to name `@nicejsisverycool/tizendoom` in `dependencies`: that is what npm fetches.
- `setUp()` notices a newer one by a hash of those files. It is put in after the desktop is up, the way an update is, so it fetches the package again, and the old one stays if that fails. A running Doom is started again.
- What the Store says about the package (version, size, maker) is written in `list.js` and has to be changed with it.

## Where parts could misunderstand each other

- **Nothing serves `/doom-app/` yet.** Starting, as it is in `parts/`, has no `doom` among its parts, and parts.md, "For the build", names only `/sheep-app/` and `/notes-app/`. Until it does, Install for Doom says that it couldn't be fetched.
- The relay reads `relay.json` now (Starting, seen on 27 December 2026).
- The Terminal has no app's commands in its `PATH` (Programs), so typing `kimi login` there finds nothing. The buttons on Kimi's page run it.

- parts.md says that `change` "gives `restart`". It gives the list of program ids, and that list also has a property `restart` with itself in it, so both readings work.
- Settings has to refuse secrets in the action `change`. `os.apps.change` can't tell who is asking, and accepts them, as parts.md says.
- `about: 'your-projects'` opens the list at that place. parts.md knows only an app there. An app with that id would win.
- An app that wants `GITHUB_TOKEN` doesn't count it as missing here, because the question comes when it starts. If Desktop does count it as missing, such an app would never open.
- `files.json` for Sheep is read as a list of paths, or as `{ files: [...] }`.

## Wrong or missing in the pages

- "Every file that comes later is data" says nothing about code files that a program changes. An update replaces them, as the page says of code.
- In WebContainers `esbuild` is swapped for another package whose `package.json` has no `bin`. What npm's record says is used then. Its npm record looks native, so it is let through by name.
- A project's install script can look for `.git`, so that is deleted only at the end.

- apps.md says that Canon opens public projects on GitHub by their address. The Canon of 23 December took folders only in a browser. Whether version 1.3 takes an address wasn't tried here, so its page in the Store speaks of fetched projects only.

## Not working, or not tried

- **28 December 2026, the buttons’ names and the line for screen readers.** 35 unit tests pass, on Node 25 (no Node 22 here). Walked through in headless Chrome beside the stand-ins, with a registry and a project of our own and nothing from the internet: search, install, a failed install, cancel, a library, an app’s page, a failed and a good update, uninstall, a project, What works here. Names were read from Chrome’s accessibility tree.
  - **Not tried:** a real screen reader, so whether the line is heard as written. The `.browser.js` tests: there is no Playwright here. The names that changed are changed in `screen.browser.js` and `large.browser.js`, unrun.
  - **Open, parts.md on tests:** most `*.browser.js` don't pass with the stand-ins. Seen offline: they expect `/home/me`, and the stand-in's home is a temporary folder. Others need npm, GitHub or the real Runtime. `large.browser.js` and `list.browser.js` can't use a real Runtime from here any more.
  - The finished Settings from `parts/` ran beside Apps for Save on an app’s page (through its `change`). Its own screen didn’t draw beside these stand-ins, which lack Sites. Starting, Runtime and Files weren’t run: a build needs esbuild, which isn’t here. By reading only: `change`, `list()`, `tried()`, `code.txt`, `relay.json` and `works-here.js` fit them.
  - Starting in `parts/` now serves `/doom-app/`, and Programs handles `again`, so what is said below about those two is out of date. Programs still doesn't read `start.env`.

- 27 December 2026, the pages for commands, the Store, what works here and handing out: `node --test test/*.test.js` (35 pass), and by hand in Chromium beside the stand-ins, without the network and with a pretended npm. `lines.json` says line by line what was seen and what is open. The `.browser.js` tests were not run: there is no Playwright here.
- **`try.js` has not been run here against a real Harbour OS.** The owner’s side ran it and found it too early and without the runtime’s name, which is mended. It was tried against a pretend one only. Until `tried.json` is replaced, it says `null` for nearly everything.
- **Programs has to do two things** that the records page asks and `parts/programs` doesn't yet: give an app's programs `start.env`, and start it again after a crash if `again` is set. Until the first, what an app always gets is also among its settings.
- Desktop reads `hands_out`. It isn't in `parts/`.
- `/works-here` as plain HTML, and `/llms.txt`, are Starting's. Nothing here hands it the page.
- The Store asks npm how large each of our apps from npm is, once while it is open.
- `tried.js` imports `tried.json` as JSON. Chromium and Node take that. Starting's build was not run with it.
- The record page keeps an uninstalled app's settings in a value `app:ID`. Apps still uses `kept-apps`. That line wasn't among those to do.
- Claude Code's `signed_in` names its key only, and Kimi Code's nothing: the files they keep after signing in weren't looked for.

- 27 December 2026, Doom: the real Doom folder wasn't there. A stand-in folder was installed with the real package from npm, on a computer, not WebContainers. The game itself, its keys, thumbs and saving are Doom's, and weren't tried.
- 27 December 2026: Apps was run beside Programs, Settings' `change` and Starting's sequence from `parts/`, with stand-ins for the rest: install, start, change, restart, a newer Doom, uninstall. All passed.
- 27 December 2026, the browser tests with the stand-ins and no Runtime: `doom.browser.js` passes. `screen.browser.js` passes apart from one path (the stand-in's home folder is not `/home/me`), with the browser's requests to npm passed on by hand. In the other five files 8 tests pass and 11 fail, each of which failed before this change too. They want the real Runtime or GitHub.
- 27 December 2026: the start command failed where there was no `runtime` folder. With `here.cjs` it starts. The browser tests were not run: they need the real runtime.
- 27 December 2026: tried once with the Programs' `whatToRun`, Settings' `change` and Notes from `parts/`, and a stand-in runtime that ran real node, npm and git on a computer. Not WebContainers. `lines.json` says line by line what was seen.
- No Kimi account or key, no relay, and nothing at Kimi or Anthropic could be reached.
- **Your projects** were tried with a pretend GitHub that lists a real public project. No private project was ever cloned, because there is no account here.
- Claude Code was started without a key: it says “Not logged in · Run /login”. `/login` was tried with a made-up code, up to Anthropic's refusal at the live address. A real account wasn't tried. Its page in the Store doesn't ask whether there is a relay, and says what is true for both.

- `api.github.com` was blocked where this was made. Its answers are pretended in the tests. Fetching a public project with `git` is real; a private one with a real token has not been tried. No GitHub project was started from start to finish: the one tried has nothing to start.
- Tried only with stand-ins for the other parts, and not on a real phone, only in a phone-sized window.
- Harbour starts and serves. Whether its page shows depends on Runtime taking out its rule against that, and wasn't seen here.
- Claude Code was started with a made-up key, as far as its first question.
- React files can't use Tailwind classes or `@/…` imports. The second gives a message, the first just looks plain.
- A package whose native part is hidden in one of its dependencies is only found out while installing or starting. The same goes for programs that need Bun.
- Dock and Store may draw different pictures for an app without an icon, because each makes its own.

## 28 December 2026: what the owner found

- Sizes: how much there is to download is the `content-length` of the package file, asked with `HEAD`; npm’s record only has the room. That registry.npmjs.org lets a web page read it is not checked: only a pretend npm was used. Where it doesn’t, only the room is shown.
- Canon’s own refusal of an address on GitHub (“Look whether the internet can be reached”) is Canon’s, and can’t be changed here. Its page in the Store now says that such an address doesn’t open. **Commands** should learn `git config --show-scope`: the copy in `parts/` doesn’t know it. When it does and an address opens, the sentence in `list.js` goes. **Canon** should say that it can’t open them yet and offer `git clone`, and blame neither the internet nor the address.
- **Controls** (the script in a page): `window.open` with a path such as `/other` opens a browser tab. It should resolve what is given against the page’s own address before it decides whether it leads away.
- **Desktop** (`handing.js`) and **Controls** (the script that takes the file): an answer of 500 is reported as handed to the device; it should be “the file can’t be read”, with **Try again**. A file over 200 MB is left to the browser with no notice; there should be one that says so. Neither part was in `parts/`, so which of the two is at fault wasn’t seen. Apps gives Desktop only the record’s `hands_out`.
- Get at a project now allows `git:OWNER/NAME`, as settings/github.md says. It names the app `terminal`, because `allow` wants one and the yes is kept for the workspace. **Permissions** should ignore the app for such a name.
- Tried in Chromium beside the stand-ins, with a pretend npm and GitHub and no internet: the sizes, searching, Which AI, a folder installed, the pages of Claude Code and Canon, Get. `screen.browser.js` for what needs no npm: two pass, and two fail for lack of npm, as they did before these changes. The other `.browser.js` tests were not run. Real npm, GitHub, Canon and Harbour OS were not tried.

## 29 December 2026: new lines of the description

- **Scripts** (`scriptInstead` in `facts.js`): the choice is a waiting state of the job (`job.choice`), drawn in its line. `.harbour-app/app.json` has `script` and `base`.
- **Keep as an app**: `os.apps.keep`, `os.apps.keepForm(program, { x, y, below, window })` and `install` with `program:ID`. `app.json` has `kept`, so that an update keeps the command, name and icon.
- **GitHub**: a commit is fetched with all of the history and checked out, and `app.json` has it whole. A typed `…/commit/SHA` address takes that commit too.
- **`try.js`** leaves entries with `by_hand` alone.
- **For other parts:** Desktop: the menu, the notice and the command list call `keepForm`. Controls: `install` takes `program:ID`, `name` and `command`, and the descriptions of `install` and `run` say so and name `file:PATH`. Runtime: `figures()` should give each process its `ports`. Files: fetch again by the `commit` in `app.json`.
- **Tried** in Node with real git and node, pretend parts, GitHub and npm, and a fake DOM: 42 unit tests pass (Node 25), and the stand-in server serves the new files. **Not tried:** a browser (no Playwright), so no looks or layout of the script choice and the form; real npm, GitHub, WebContainers, Desktop, Programs or Controls; the `.browser.js` tests.

## 30 December 2026: Keep as an app

- `os.apps.canKeep(program)` is there for Desktop, which draws the menu, the notice and the command list.
- **No room to keep it** (`kept-here.js`): what `install` answers has `kept`, and a `note` when it is `false`. A notice says it to whoever pressed Install, and the app's page has it for as long as Files says that something of the app waits.
