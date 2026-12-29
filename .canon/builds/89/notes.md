Start: npm test
Packs: github-sign-in, through-a-relay

# Permissions: notes

`index.js` has `create(os)`: `ask`, `allow`, `env`, `secrets`, `github`, `sites`, `hide`, `begin` (which handles `answer`). It draws
nothing. Desktop shows questions from the records; Store and Settings show what was allowed and kept.

`git.js` needs the finished `commands` next to this folder, and counts on its `isFrom(request, word)` giving `{ project, send }`
or `null`, as commands/desktop.md says. `npm test` uses it when it is there, and otherwise the stand-in in
`stand-ins/commands/` (`stand-ins/without-commands.js`), and says so. The stand-in seals in its own way, so passing with it
says nothing about the real `git`. `test:browser` and `github.browser.js` need the finished parts and have no such fallback.
Both were changed for the question per project and **have not been run since**.

Checks: `npm test` (under 2 s, stand-ins for the other parts) and `npm run test:browser` (about half a minute:
the finished `git` in the real runtime; needs Playwright and `npm run build`).
`stand-ins/` is only for these. `github.browser.js` tries the whole sign-in on the built desktop (`npm run build` first,
then about 15 seconds).

`stand-ins/github.js` is a pretend GitHub. `node permissions/stand-ins/github.js 4999` starts it, and our server uses it with
`TEST_GITHUB=http://localhost:4999 GITHUB_APP_CLIENT_ID=Iv1.pretend GITHUB_APP_CLIENT_SECRET=pretend-secret`. The page
itself asks `https://api.github.com`, so a browser test has to send that to the pretend one's `/api`, as `github.browser.js` does.

## The sites (`sites.js`)

`may` asks, `word` never does: it gives the word only for what is allowed at that moment. Kept in `harbour-os-3-sites`.

- **Apps' list** is asked with `os.apps.list()`, giving `{ name, sites }`. parts.md names no such function. **Apps has to offer it**, or the
  first list starts empty. It is asked only after every part has begun.
- **The owner:** the server's `{ word, ends }` doesn't say whose the word is. An `owner` boolean in that answer is read if it comes.
  **Starting's server has to send it**, or `state().owner` stays false, and Settings would tell the owner to connect GitHub.
- `github.com` is on the first list only if one of our apps names it, so by default the first `git push` is asked about.
- `allow(app, 'site:HOST', yes)` puts a site on the list or takes it off.
- Nothing in the finished Settings, Desktop or Programs uses `sites` yet: no screen changes the choice, and no line in Activity has a button.
- Not tried: a real relay, its page's side, the runtime, the real Apps.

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
- The Store’s **Get** says its yes with `permissions.allow(APP, 'git:OWNER/NAME', true)`. parts.md names no way.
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
- Activity gets one `question` line when asked and one when answered or dropped. `from` is the `from` object of
  whoever answered.

## What the pages don't say, and this counts on

- `desktop.notice` takes one more field than parts.md has, `person: true`, which marks its button as the person's own. A
  Desktop without it would show the button all the same, and `connect` would still refuse an AI.
- When a small window is blocked, `sessionStorage['harbour-os-github']` holds `{ "gone": true }` while the page is away, and
  the server's page goes by that. `harbour-os-3-permissions` there holds the address to come back to.

- `env(app, program)`: ids or records are both accepted. Programs has to call it for every program.
- Questions aren't in `env`'s answer, so Programs has to see that one is up (a question with `for` = the program)
  or that `env` hasn't answered, to show `waiting`.
- A program that is `stopping` counts as ended for its question, so that stopping a waiting program can't hang.
- Whoever changes or deletes an app's secret does it with `secrets`, and writes `{ secret: true }` in `settings`.
  A stored secret without that mark is not handed out (so a brought-back workspace gets none).
- Apps composes the install question and Outside the one about letting an AI in; both use `ask`.
- The log line's `from` has no stated shape.

## What doesn't work, or isn't checked

- **The other parts beside this one (in `parts/` of the last job) don't yet fit what the pages say now:**
  - Desktop shows **Allow** on a question with `connect`, not **Connect GitHub**. Pressing it does open GitHub.
  - Desktop's **Disconnect** in the label isn't marked for the person alone, and isn't called **Stop it**.
  - Settings has no list of what `git` may do (`github.git()`, `takeBack`), and still has the switch “Let Terminal use it,
    for git”, which now gives a terminal nothing.
  - Outside's question still lacks “and get programs from the internet”.
  - Settings has no **Try it**.
- Store, Files, Assistant, Starting, Commands and Records weren't there. So `POST /auth/github/narrow`, the real `git`,
  the Store's **Get** and the values kept with a workspace were tried with stand-ins only.

- The new Desktop offers **Allow it through our server** on `site` lines in Activity. The Programs here writes none, so
  that button was tried only with a line written by hand.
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
