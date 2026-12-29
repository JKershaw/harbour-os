Start: npm test
Packs: github-sign-in, through-a-relay

# Permissions: notes

`index.js` has `create(os)`: `ask`, `allow`, `env`, `secrets`, `github`, `sites`, `hide`, `begin` (which handles `answer`). It draws
nothing. Desktop shows questions from the records; Store and Settings show what was allowed and kept.

`git.js` imports `commands/for-desktop.js` from beside this folder, and counts on its `isFrom(request, word)` giving
`{ project, send }` or `null`, as commands/desktop.md says. `npm test` always puts the stand-in in `test/stand-ins/commands/`
in its place (`test/stand-ins/without-commands.js`, which needs Node 22.15 or later), also when the finished part is there:
the tests speak `git`'s side as that stand-in does. So passing says nothing about the real `git`.

Checks: `npm test` (under 3 s, stand-ins for the other parts) and `npm run test:browser` (about half a minute: the
finished `git` in the real runtime; needs Playwright, the finished parts and `npm run build`). Tests and stand-ins are in
`test/`. The whole's `npm test` runs `test/*.test.js` with nothing from our `package.json`, so `permissions.test.js`
imports `stand-ins/without-commands.js` itself, and only then, with `await import`, what leads to `git.js`. A new test
file that reaches `git.js` has to do the same. `test/github.browser.js` tries the whole sign-in on the built desktop (`npm run build` first).
**Neither browser test has been run** since the question per project, or since the move into `test/`.

`test/stand-ins/github.js` is a pretend GitHub. `node permissions/test/stand-ins/github.js 4999` starts it, and our server uses it with
`TEST_GITHUB=http://localhost:4999 GITHUB_APP_CLIENT_ID=Iv1.pretend GITHUB_APP_CLIENT_SECRET=pretend-secret`. The page
itself asks `https://api.github.com`, so a browser test has to send that to the pretend one's `/api`, as `test/github.browser.js` does.

## The sites (`sites.js`)

A “Not now” counts for the asking program until it ends; asked without a program, for a minute. `may` asks, `word` never does: it gives the word only for what is allowed at that moment. Kept in `harbour-os-3-sites`.

- **Apps' list** is asked with `os.apps.list()`, as parts.md says, and counts those with `relay: true`. **Apps has to offer it**, or the
  first list starts empty. It is asked only after every part has begun.
- **The owner:** the server's `{ word, ends }` doesn't say whose the word is. An `owner` boolean in that answer is read if it comes.
  **Starting's server has to send it**, or `state().owner` stays false, and Settings would tell the owner to connect GitHub.
- `github.com` is on the first list only if one of our apps names it, so by default the first `git push` is asked about.
- `allow(app, 'site:HOST', yes)` puts a site on the list or takes it off.
- Settings and Activity change the choice and the lists. Not tried: a real relay, its page's side, the runtime, the real Apps.

## What the pages left open, and what was chosen

- **Who may answer:** the person, or an AI whose `from.mayAnswer` is true. Never the Assistant, never a script
  (`harbour.do` from the console), never an AI about a question whose `app` is its own name. So an app whose id
  equals the AI's name can't be answered by that AI either.
- Answering twice the same way is fine; the other way gives `ended`.
- **Two GitHub questions.** An app with a `GITHUB_TOKEN` setting gets the account’s own key, after “Let NAME use your GitHub
  account?” (`github.js`). `git` asks about one project, and gets a key made for it (`index.js`, `grants.js`). No other
  program finds one: a terminal gets `HARBOUR_ASK` and no `GITHUB_TOKEN`, as every program does.
- An app with a `GITHUB_TOKEN` setting that has its own value in it uses that, and isn't asked about the account.
- With no account connected, such an app starts without asking.
- **What `git` may do** is the workspace's value `git`. It counts only with a mark that this browser keeps beside its
  secrets, and for the account it was said about, so that a `.zip` from somebody else can't bring a yes along.
  A `.zip` from this browser can bring back a yes that was taken back since.
- The Store’s **Get** says its yes with `permissions.allow(APP, 'git:OWNER/NAME', true)`, as parts.md says.
- `git` asked for a key with a pasted token gets that token. A key that can't be made is never replaced by the wider one.
- When the account changes while a `git` question waits, it is asked afresh, so that its first button fits.
- `secrets.get` gives `undefined` for what isn't there. Spaces around a secret are trimmed.
- **`hide`** turns a secret into its first four, dots and last four (all dots under 12 characters), also as written
  in an address. Under 6 characters it is left alone. It covers every workspace's secrets. If `ai` is kept as JSON,
  only its `key`, `token` or `secret` fields are covered.
- Secrets are in `localStorage` (not IndexedDB), so that `hide` answers at once. Not encrypted: whatever could read
  it could read the key to it too.
- The `git` folder is watched, and also read every 2 s while a program is alive, in case the watch misses a file.
- **The GitHub account** (`account.js`). The first time in a browser it opens GitHub's page for choosing projects, and once
  that has worked only the one for signing in, also after Disconnect. `connect({ choose: false })` only signs in.
- Nothing tells when somebody closes GitHub's window without an answer: with our headers the browser says at once that it is
  closed. So the button stays, pressing it again opens another one, and after 10 minutes the waiting ends.
- `connect` refuses without a real click (`navigator.userActivation`), so that no AI can get there by a side door.
- Connected as somebody else than before, all apps have to ask again. After GitHub ended it, what was allowed stays.
- Renewing: after a failure in half a minute, then twice as long each time, an hour at most. HTTP 400 from our server is a
  refusal, anything else a failure. At each start the token is tried once, to hear early that GitHub has ended it.
- An app with a `GITHUB_TOKEN` keeps the old one after a renewal, until it is started again.
- `hide` goes on covering tokens that were renewed, until the page is reloaded.
- What a pasted token sees is asked with `/user/repos`, because `/user/installations` is only for an app's token.
- Removing the GitHub account also takes `github` out of `allowed` in closed workspaces, the next time each opens.
- Whether the server takes it further for this person (`sites.state().owner`) goes by the account’s name. Somebody else
  connecting, also without Disconnect, is asked about anew. A renewed token of the same person isn't.
- Activity gets one `question` line when asked and one when answered or dropped. Of whoever answered it keeps `by` and
  `name` only: `from` also carries `onStop`, a function, which a record can't keep.

## Only the newest press counts (`account.js`)

Connect GitHub, a token (pasted, or `secrets.set('github', …)`), Disconnect and erasing, in any tab, each supersede what
came before. The newest is kept as `press` in `harbour-os-3-permissions`. A token that was still being tried fails with
`ended`, an answer from GitHub's page is dropped, and so is a key for `git` or an account name that was still on its way.
An answer from GitHub's page doesn't say which press opened it. So a window left open from an earlier press counts like the
newest one, and its refusal can end the waiting of the newer one (the token that the newer one brings is still taken).
Not run in a browser: Playwright, the runtime and Starting weren't there, so neither `*.browser.js` was run.

## Open: two programs, one question (permissions.md, “waiting for you”)

When two programs want the same site, only the first is marked. parts.md says “Several requests for one host wait for one
question”, and a question's record has one `for` (things/records.md), which is all that Programs and Desktop go by. Both
can't hold. To mend it, the pages have to let `for` name several programs (Records' page, then Programs and Desktop mark
each, and Permissions fills it in), or say one question for each program (Permissions alone; an Allow already answers the
others). Mended here: a question that was first asked for no program is asked again for the first program that waits.

Also not marked, and not changed: after **Connect GitHub** on `git`'s question, the question is gone while `git` waits for
the account. Only the notice says it then.

## What the pages don't say, and this counts on

- When a small window is blocked, `sessionStorage['harbour-os-3-github']` holds `{ "gone": true }` while the page is away, and
  the server's page goes by that. `harbour-os-3-permissions` there holds the address to come back to.
- The server's page also has to use `harbour-os-3-github` for its `BroadcastChannel`. parts.md, “The server”, still says
  `harbour-os-github`; the owner said Starting writes the new name from now on. Starting wasn't here to try it with.

- `env(app, program)`: ids or records are both accepted. Programs has to call it for every program.
- Questions aren't in `env`'s answer, so Programs has to see that one is up (a question with `for` = the program)
  or that `env` hasn't answered, to show `waiting`.
- A program that is `stopping` counts as ended for its question, so that stopping a waiting program can't hang.
- Whoever changes or deletes an app's secret does it with `secrets`, and writes `{ secret: true }` in `settings`.
  A stored secret without that mark is not handed out (so a brought-back workspace gets none).
- Apps composes the install question and Outside the one about letting an AI in; both use `ask`.
- The log line's `from` has no stated shape.

## What doesn't work, or isn't checked

- **One line of parts.md is not met:** `test/git.browser.js` takes its server from `runtime/test/real-server.js`, and its
  page imports `/real-runtime.js` from there, although a test takes what it pretends from its own folder. Replacing them
  needs the finished Runtime, to see what it asks of a server and how it is started.
- **Tried on 28 December**, in Chromium, with the finished `controls`, `desktop`, `programs`, `settings`, `outside` and its
  `harbour-bridge.mjs`, and made-up records, runtime, Starting, Files, Apps, Assistant, `git` and GitHub: connecting by the
  button and by a token, an app's question, `git`'s question and Take back, a site's question, the list and Activity's
  **Allow it through our server**, letting an AI in with and without the box, `use` and `press` on what is for the person
  alone, Stop it, a reload. `lines.json` of that job says which lines of permissions.md this showed. Records, the real
  runtime, Commands, Apps, Store, the real Files, Assistant and Starting weren't there.
- Seen in the finished parts, not ours to change: when an AI that may answer presses **Allow** on a question about
  itself, the answer is refused and the question stays, but `use` says `ok`. And Settings has no **Try it** for the
  Assistant or the small AI, for which parts.md now has `assistant.ask(which)`.

- A token replaced with `secrets.set('github', …)` while GitHub can't be asked for its name doesn't ask anew whose
  server it is. Settings and Connect GitHub don't go that way.
- A `git` killed outright (`kill -9`) leaves its request; its question stays until answered or its program ends.
- The `GITHUB_TOKEN` of an app stays in programs already running after it is taken back.
- `hide` can't recognise a secret that is split, encoded otherwise (base64), or broken over two terminal lines.
- **Nothing here was tried with the real GitHub**: there is no account and no app here. The pretend one answers as the pack says.
- **To set in the app at GitHub**, besides what the pack names: “Redirect on update”. Without it, somebody who has installed
  the app before (**Choose others**, or a second computer) isn't sent back after saving. They can press Connect GitHub and
  then “only sign in” in Settings, and projects chosen meanwhile are listed when the desktop gets the focus again.
- When the page had to go to GitHub itself, a clone that was waiting has ended with the page, and has to be typed again.
- The time of a token's end is the server's. A computer whose clock is wrong renews too early, or when GitHub refuses the token.
- No screenshots: this part has nothing to look at.
