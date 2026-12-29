# GitHub

The one account there is.

- **Connect GitHub** is one button, here and wherever GitHub is needed. It opens GitHub's own page, where the person signs in, and, if they haven't done that before, chooses which projects may be used, all or some.
- Then the window closes, and whatever they were doing goes on by itself: the clone that had asked for it gets its answer. There is nothing to copy.
- It works the same on a second device, and after **Disconnect**, although GitHub knows the app already then.
- Before that, one sentence says where it goes: GitHub refuses web pages, so `git` reaches it through our server's [relay](../starting/relay.md), encrypted from the tab to GitHub, so that our server can't read it.
- Where the relay doesn't name `github.com`, projects can still be fetched, straight from GitHub's own service for programs, and `git push` says that nothing can be sent.
- Then it shows whose account it is, **Your projects**, which leads to [their list](../apps.md#your-projects) in the Store, and **Choose others**, which goes back to GitHub's page. When the person is back in this tab, whoever closed the other window, the list shows what is chosen now.
- It stays connected. Nobody notices that the token is renewed. If GitHub ends it, a notice says so, with the same button.
- **Disconnect** forgets it here, and says where at GitHub one can take the permission away for good.
- Somebody who would rather make a token can paste one in, behind **Use a token instead**. It says which kind is enough: one that can only read and write the projects they choose. It is tried at once, and one that doesn't work isn't kept.
- Pasting a token is all there is when the server has no app of ours at GitHub.
- The server does this at `/auth/github/`, and finds what it needs in `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET`. The app at GitHub is called `harbour-os`, and is sent back to `/auth/github/callback`.
- How it works is in the pack [Signing in with GitHub](../../packs/github-sign-in.md).
- The Store uses it to list the person's projects and to install private ones.

## What git may do

- The first time `git` needs the account for a project, a question names that project and what for: "Let `git` read `OWNER/PROJECT` with your GitHub account?", with a box "It may also send to it". A `git push` asks without a box: "Let `git` send to `OWNER/PROJECT` with your GitHub account?" A yes to that is one for reading as well.
- A yes counts for this one project, and for reading or also for sending. Another project is another question.
- **No question comes twice.** Connecting from a question of `git`'s counts as the yes for what it had asked, and pressing **Get** at a project in the Store as the yes for reading that one.
- It is the same for every `git` on this computer, whether somebody typed it in Terminal, or a program such as Claude Code or Canon has started it.
- **Only `git` gets the key**, and an app that was given the account's key as a whole, as the last line here says. No other program finds one, not as `GITHUB_TOKEN` and not in a file. One that means harm could ask as `git` does, and then the question names the project. That helps against accidents and not against intent.
- The key that `git` gets is made by GitHub out of the wider one, good for this project alone and for what was allowed, and ends by itself. Our server asks GitHub for it. A token that somebody pasted can't be made narrower, and then the question says so.
- What has been allowed stands here as a list, each project with "read" or "read and send", and a button that takes it back. It counts from the next `git` on.
- When nobody has connected an account, `git` waits, and the question has **Connect GitHub** in place of **Allow**. Pressing it is the click that opens GitHub's page. "Not now" is a no for this `git`.
- If nobody has connected an account and the server has no app at GitHub, `git` gets a no at once, and a notice says that a token can be pasted here.
- An app can have an account's key too, if its `harbour` part has a setting called `GITHUB_TOKEN`. That question says that it is for every project that was chosen at GitHub. `git` inside that app uses it too, and then isn't asked about single projects.
