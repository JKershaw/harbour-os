Start: node try/start.js
Packs: github-sign-in, plain-javascript, through-a-relay

# Starting

Made: this folder, which is `harbour-os/starting/`. `server.js` and `build.js` here are the server and the build.

`node try/start.js` puts a `harbour-os` together in a temporary folder (the three files at the top, this folder, the parts next to it,
stand-ins for the rest), then runs `npm install`, `npm run build` and `node server.js` there, on `PORT` or 3000. With the
stand-in engine of Node in a tab nothing really runs in its terminal.

**At the top of `harbour-os/`** lie `server.js` and `build.js`, one line each that imports the file here, and `package.json`.
They aren't Starting's to make. `top/` has them for `try/`, which takes those of `harbour-os`, one folder up, if there are any.

Tried on 28 December with the new Runtime (its engine a stand-in), the finished Apps and Settings, and stand-ins for the
rest: `npm test` (24 pass, 29 since) and `npm run test:browser` (13 and 8 checks), both on Node 25 and 22. The first browser check
runs a line only with the real engine and the real Commands, and says when it leaves that out. For the browser tests
Playwright has to be found from that folder.

On 29 December the ship, `/stack` and `stack.harbour.cat` were added, with the finished Stack, Apps, Files, Controls,
Runtime (stand-in engine) and Settings: `npm test` (31) and the browser checks of Starting pass. `settings.browser.js`
timed out as before. `try/parts/stack` stands in for Stack in the tests. The stand-ins for Desktop and Programs now have
`open`, `element` and `guard`, so that the real Controls can open Stack and Welcome's buttons with `try/start.js`.

The tests are in `test/` and pretend only from `try/`. `try/assemble.js FOLDER` wants a full path.

Welcome says what a press opened in `.starting-heard`, a line in the body, because Welcome itself closes then.

The build and `npm test` leave `runtime/node-in-a-tab/` alone: it is fetched, and its styles and names are its own.

`npm run build` has Runtime's `bring.js` fetch Node in a tab from GitHub. Without the internet, `npm run build` and
`npm run dev` need `NODE_IN_A_TAB`. `try/start.js` takes the stand-in engine by itself then, and says so.

## Node in a tab

`runtime/bring.js` expects `dist/node-in-a-tab.js` from its build. At the address of a port `server.js` gives its
`pages/node-in-a-tab.sw.js` for `/node-in-a-tab.sw.js` and its `pages/node-in-a-tab.html` for the rest. The stand-in
engine uses the same names. A program's page was seen in a frame at `4001--me.localhost`, and under a `PAGES` domain.
The engine puts no port in such an address unless `PAGES` has one, so for trying, `PAGES=*.os.localhost:PORT`.
`NODE_IN_A_TAB=FOLDER` uses one that is built already: the project, or a folder with the built files themselves.

## A full browser

A `QuotaExceededError`, whatever was being done, gets the card “This browser has no room left”, also when a part has
put it into an error of its own as its `cause`. Seen with the error thrown at five steps of a start, with the real Files.
Chromium's quota override (29 December, 1 byte to 30 kB) brought no card: Files then opens without saving, with its
notice and **Take a copy**.

**Take a copy** on the card is there only when the failure came after the files were read (`sequence.js`), because
`files.workspaces.download()` reads them out of the runtime. It reads the windows first if they weren't. Before that
there is **no button**, which is where a really full browser is most likely to stop. What is missing:

- **Files** has to hand over the last save as a `.zip` with nothing started (files/room.md, “When there is no room to
  start”), and parts.md has to name it. **Runtime** may have to read a save without starting.
- **Files**' `at()` (`store.js`) can throw an `AbortError` in place of the transaction's own `QuotaExceededError`, when a
  request is turned down because the transaction is given up, and `loadFiles` words a full browser anew without the
  error as `cause`. Then the card can't tell that it is about room. Files should keep the browser's error.

## Until the desktop can be used

`<html>` has the class `starting-up` until the first `ready`. While it has, `page/page.css` hides every child of the body
except Starting's line, ship and card, Files' `.files-cover` and Stack's `#stack-page`. **A part that has to show
something during a start** needs one of those, or a change to that list. A restart doesn't hide the desktop again.

The style sheet stands at the end of the body, so that the page is seen while it is on its way, with a script after it
that holds the desktop's own script back until it is there.

`slow.js` counts how long nothing has moved. `page/page.js` has its own few lines for the time before the desktop's
script has come. `status` gets it all inside `stage`, because Controls passes on only `stage`, `ready` and `blocked`.
**Controls** and parts.md would have to name more for fields of their own, such as since when.

How far it is comes from `files.state().progress`. Files gives that while it saves (so a restart shows it), and nothing
while it loads. **Files** should give it during `loadFiles` too (**Runtime** tells nothing of a restore), and then
“Bringing back your files, 40 of 170 MB” shows without a change here.

## The ship

`ship.js` is the drawing's `harbour()`, on the page that stands in for the desktop, and takes no press. When the desktop
is ready it is shown at once, and the water sinks over it, with windows cut out by `desktop.element(id)`. It ends on the
dock's height, 56px, or 48px on a phone or tablet, by `desktop.layout()`. The plus that pops up and the bar's words
fading in, as the drawing has them, are Desktop's.

## `/stack`

The build makes `dist/stack.html` from `page/index.html` and Stack's `head.html`, `page.html`, `page.css` and `page.js`.
There the desktop's style sheet comes after Stack's element, so that the page doesn't wait for it. The build stops if
`index.html` loses a line that this goes by.

## What the other parts have to know, or I assumed

- **Files** doesn't give `blocked` in `state()`, though parts.md has it. So a second tab at `/stack` isn't known to be
  one: **Open Harbour OS** makes the page a window that waits, where stack.md says that it leads to `/`. Files should give
  `blocked` while its card waits or another tab has the workspace. Starting passes it on, and hides the ship then.
- **Desktop** (not finished): windows must be found by `element(id)`, and its dock should be as high as dock.md says.
- **Runtime** must look at every `run` whether the commands are there, not once at `start`. Starting puts them in after
  `start` and `loadFiles`, and writes `lib/for-node.cjs` after all the other files.
- **Desktop**: `open({ screen: 'welcome' })` works once `begin` has registered the screen. `desktop/look.css` must exist.
- **Files**: while `lock()` waits for another tab, Files shows the offer to take over, over the page with the ship.
- **Settings**: `starting.installer()` gives the browser's own event. Call `.prompt()` on it. `starting.on` tells when it
  comes and goes.
- **Runtime** asks `sites.word({ host, old })` before each connection. The page's side calls `ask({ host, old })`, one thing,
  because that is what Node in a tab hands on to the runtime's `answer`. An error with the code `ERR_HARBOUR_SITE` reaches
  the program as it is.
- **Permissions**: `sites.state().owner` is the `owner` that `POST /relay/word` gives along with the word.
- **Apps** has `apps/relay.json`, a plain list of hosts. Without it the relay goes to `RELAY` only and says so at the start.
- **Apps**: `/sheep-app/files.json` is a list of relative paths, only of what the server gives out (`handedOut` in
  `build-rules.js`). One file that answers 404 keeps Apps from putting the whole app in. Hello has to be inside Apps' own code: nothing else is served.
- **Controls**: if it doesn't set `window.harbour`, Starting does.

## What the build does that a part could trip over

- All 16 folders must be there, Commands and Stack included (Doom may be missing).
- Folders called `test`, `tests`, `try`, `fixtures`, `stand-in(s)` or `dist` are not built. A part must not keep code it
  needs in one.
- One bundle: a dynamic `import()` doesn't make a file of its own, so that a new version on the server can't break an
  open page. The small AI's library is the exception, and `@mlc-ai/web-llm` is led to `/small-ai/web-llm.js`.
- `.svg`, `.html`, `.md` and `.txt` are imported as text, pictures and fonts as addresses.
- Styles: packages' first, then `desktop/look.css`, Desktop's, and the others'.
- "A name that isn't in the list": `var(--x)` stops the build if `--x` is neither in `look.css` nor set anywhere by a part.
  Names a part sets for its own layout are let through.
- If a `needs.json` asks for something that isn't installed, the build writes it into `package.json` and runs
  `npm install`. Of two versions the newer wins.
- `npm test` runs the tests in every part's `test` folder, Commands' too.
- `node build.js --watch` is the same as `--dev`.

## Decided where the pages were silent

- The line about what is happening is below the ship. In a restart, where the desktop stays, it is at the top.
- The browser asks before the tab closes when something isn't saved, when a terminal is running something (its last
  line doesn't end with `❯`), when a `run` line that serves no page is alive, or an app with only a terminal. Not for a
  shell at its prompt, nor for an app that serves a page.
- A restart that fails because saving does brings the programs back, if the runtime still answers.
- A newer version is looked for when the tab comes back into sight and every half hour. Its button saves, then reloads.
- With an old service worker, every cache goes except `webllm…` and `harbour-os-3…`.

- **`/auth/github/`** is in `github.js`, which `server.js` takes in. The word called `state` is signed with the app's secret and
  holds its own end, so it outlives a restart of the server. That each is good once is remembered only by the running one;
  the cookie goes too. `ends` is in milliseconds, as `Date.now()` counts, or `null` for a token without an end.
- `POST /auth/github/narrow` asks `POST https://api.github.com/applications/CLIENT_ID/token/scoped` (at `TEST_GITHUB`, the
  same path there), for our own page only. `error` is GitHub's `message` when it refuses (400), `incorrect_client_credentials`
  or `unreachable` (502), or `bad_input`. A token that somebody pasted is refused by GitHub.
- `error` is GitHub's own word, or `bad_state`, `no_code`, `not_ready`, `unreachable`, `wrong_origin` or `bad_input`. `/renew` answers
  400 when GitHub refuses and 502 when it may work later. A wrong client secret counts as 502: it is our mistake, and
  nobody has to connect again for it.
- The page at `/callback` goes by a note that Permissions leaves in `sessionStorage['harbour-os-3-github']` before it goes to
  GitHub itself. Without one it closes itself, and if it can't, goes to `/` as parts.md says.
- `TEST_GITHUB` puts another address in the place of `https://github.com`, for trying. See `permissions/stand-ins/github.js`.

## Setting it up at GitHub

A GitHub App called `harbour-os`, with the callback address `https://OUR-ADDRESS/auth/github/callback`, “Expire user authorization
tokens” on, “Request user authorization (OAuth) during installation” on, “Redirect on update” on, no webhook, and only
“Contents: Read and write”. Its two words go into `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET`.

- Welcome leaves out the game when Sheep was uninstalled, the note when Notes was, and the example when Hello was. With a keyboard only the terminal moves to the front, and the others keep their order.
- `/sheep-app/` and `/notes-app/` are made in the same way (`HANDED` in `build.js`). parts.md names the first address only.
- Its buttons stand in the order of a phone in a small tab, and wherever a finger is the main pointer, such as on a tablet. The first one is the coloured one. "Try an example with a page" says it without "serves".

- A server that was given the App ID answers `{ ready: false, why }` at `/auth/github/`. `why` is for whoever runs it, and is printed at the start too. The desktop only looks at `ready`.

## Where I departed from the pages

- "Nothing is saved until everything is back": if bringing the programs back takes more than 2 minutes, saving begins
  all the same, so that a hang can't keep a whole session from being saved.

## When something would be lost, and when starting fails

- Starting puts a script into every program's page (`TELL_TYPED` in `losing.js`, through `runtime.addToPages`). It says
  that somebody types, never what, and for 2 seconds after that the browser asks. A page's `alert` of its own would also
  have asked when it sent a form, so it is the desktop that asks. A reload less than 10 ms after the last letter can get
  there before the message does (seen with a script; a hand isn't that quick).
- **Notes** should still see to it itself: ask with `beforeunload` while it says "Saving", or send what is left with
  `keepalive` on `pagehide`. A page that waits longer than 2 seconds before it writes is not covered by Starting.
- **Files** was said to show "Saved" all that while. It should say "Saving" from the first change on, as parts.md says.
- A card shows what an error says only if it is a sentence: not a `TypeError` or the like, and nothing with several
  lines, colour codes or places in the code. **Runtime** should say in a sentence why it didn't start, also when one of
  the engine's own files doesn't come. The rest is in the console.
- **The `package.json` at the top** should say `node build.js --dev`. `--watch` works too.

## Missing in the pages

- Nothing says how Runtime learns that the commands are in place (see above).

## Arriving, for AIs

`page/index.html` begins with the section "For AIs", and `page/llms.txt` is what `/llms.txt` says. **The top files have to
do the rest**: the build has to take `llms.txt` along, and `server.js` has to serve it, put `Link: </llms.txt>; rel="help"`
on the answer to `GET /`, beside `Origin-Trial` with Chrome's token for WebMCP, and give Apps' page at `/works-here`, which `llms.txt` leads to.

## The build and the server

- The build leaves `*.test.js` and `*.browser.js` out of the check of `var()` names, also outside `test` folders.
- `/works-here` is Apps' `works-here.js`, drawn at build time with text for elements. A change there to more than
  `h()` from `dom.js` would break it.
- `relay/connect.js` changes two lines of `tls/tlspipe.js`, which `wasm-bindgen` wrote for Node, and the build stops if
  they aren't as they were.
- `doom` may be missing. Every other part has to be there.
- `starting.state().blocked` is Starting's card as `{ why, choices }`, or else what Files gives, or `null`.

The sign-in's answer goes through `sessionStorage` and a `BroadcastChannel` called `harbour-os-3-github`, as hosting.md
wants. parts.md, "The server", still says `harbour-os-github`: both can't be true, and the page should be changed.
**Permissions** has to use the new name (its `account.js`), or a sign-in never arrives.

`page/harbour-sw.js` stays, although no page asks for `/harbour-sw.js` any more.

## Not tried

- Take a copy from the card with a runtime that runs programs. With the stand-in engine `download()` fails, and the card
  says why. Only the button and the call were seen to work.
- A start that is slow because of a real network or a large workspace: requests were held back instead.

- The ship with the real Desktop, in Safari or Firefox, or on a real phone.
- The real hosts `os.harbour.cat` and `stack.harbour.cat`.
- A disk that is really full.
- Saving and bringing back with the real Files: the stand-in engine saves nothing, and the stand-in for Records has no
  `snapshot` or `load`, so with `node try/start.js` and the real Files a save fails. For trying, both were added to a copy.
- `settings/settings.browser.js` of the real Settings timed out here, waiting for `.settings-workspace`. It doesn't use Starting.
- The new Runtime with its real engine. `bring.js` fetches it from GitHub, which this job didn't do.
  (The build was tried with a made-up fetched folder that had a style file.)
- The real Sheep, Notes and Doom, and the real `harbour-bridge.mjs`.
- `/auth/github/` with the real GitHub. The pretend one answers as the pack says, and `/narrow` as I remember GitHub's
  own description of it, which wasn't looked up.

- Together with the real parts other than Runtime, Apps and Settings.
- The real install prompt of a browser, Safari, Firefox, a real phone. Chromium found nothing against installing.
- A real HTTPS deployment. The redirect from HTTP was tried with the header a proxy would send.
- The first Harbour OS's own service worker: two made-up ones stood in for it.

## The relay

- `relay.js` is loaded only if `RELAY` names something. `ws` is the only package the server needs, and only for this.
- It reads `../apps/relay.json` once, when it is loaded. Those hosts count only when `RELAY` names something, and the
  hourly line names each of them, as it does those in `RELAY`: together they are the server's own hosts. The tests give a
  copy of `relay.js` a list of their own, so they don't depend on what Apps has.
- `OWNER` is the login at GitHub. Capitals and a leading `@` don't matter. GitHub is asked at `api.github.com/user`, or at
  `TEST_GITHUB/user` for trying. With `NODE_ENV=production` and `TEST_GITHUB` the server doesn't start, because the
  owner's token and the app's secret would go there. The check is at the top of `github.js`, which `server.js` always
  takes in.
- Anybody who fakes the `Origin` can have the server ask GitHub about made-up tokens. Nothing limits that yet, and GitHub
  may turn away a server's address for a while after many wrong ones.
- `isInside` in `relay.js` says which addresses are never connected to. It includes the server's own addresses and what is
  next to them, and of IPv6 everything outside `2000::/3`, so a server that only reaches IPv4 through NAT64 can't use it.
  `TEST_RELAY` goes round this.
- A word isn't kept on the server. It is signed with something that is made at each start. When the relay is off, `POST /relay/word` answers 404.
- `tls/lib.rs` is all of our Rust, and `tlspipe.js` and `tlspipe_bg.wasm` came out of it. To make them again, in `starting/tls`, with Rust, the target `wasm32-unknown-unknown`, clang, and `wasm-bindgen` in the version of `Cargo.lock`: `cargo build --locked --release --target wasm32-unknown-unknown`, then `wasm-bindgen --target nodejs --no-typescript --out-dir . target/wasm32-unknown-unknown/release/tlspipe.wasm`. Leave `target` out of the project.
- A connection that wasn't to be is opened and closed at once with a number and a sentence, because a browser doesn't tell why one was refused: 4001 the word, 4003 the host, 4004 the host can't be reached, 4008 too long or too quiet, 4029 too many.
- The visitor's address is `X-Real-IP` only where `RAILWAY_ENVIRONMENT_NAME` is set, and else the connection's. So behind
  another proxy all visitors share that proxy's address, and its limit of 20.
- `relay()` asks the server each time, and writes `relay.json` when the list has changed. Words are Permissions' business.
  Nothing calls `relay()` by itself before a word ends, though parts.md speaks of that; what it means wasn't clear.
- Tried with answers of 3 MB and 12 connections at once. The limits were tried with shorter times.
- A connection may ask with `count=1` that both sides say how much they have dealt with. It is what keeps a slow reader from filling the browser's memory. See `commands/NOTES.md`.

## The anchor

`anchor.svg` is the drawing. `icons/icon.svg` and the three PNGs are the same on white, and a test compares the two SVG
files. The PNGs are screenshots of such an SVG: 192 and 512 with round corners and the field of 24 at 80%, the maskable
one square and at 70%.
