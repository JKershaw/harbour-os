# Permissions

There is one real wall, and it is the browser: programs can't touch the person's real computer, files or other tabs. Inside it, programs in the same workspace can see and change each other's files, and can use the internet as far as a web page can, and some more sites [through our server](settings/sites.md). Harbour OS says that plainly, and only asks about things it can really refuse.

It asks before:

1. **Installing an app** that isn't on our own list, whether from npm, from GitHub or from another address. "Install `NAME` from npm? It will be able to read everything in this workspace and use the internet. It can't touch your real computer."
2. **Giving an app a saved account or key.** "Let `NAME` use your GitHub account?" For `git` it is [about one project](settings/github.md#what-git-may-do).
3. **Reaching another site through our server.** "Let `NAME` reach `HOST` through our server? That site refuses web pages. Our server passes everything on encrypted and can't read it. Whether the site allows it is between you and them." Only when [the sites](settings/sites.md) are set to ask.
4. **Letting something outside control the desktop,** in the words that [An AI on your own computer](controls/outside.md) has.

It doesn't ask permission for anything else.

- A command the person typed is permission already. `npm install` never waits for an answer. An AI that may run commands can get packages with `npx` too.
- A question has two answers, **Allow** and **Not now**. For a site it says that this counts for every program in this browser. "Allow" is remembered, except for letting an outside AI in, which ends with the connection or a reload. It can be seen and taken back on the app's page in the Store, for `git` under [GitHub](settings/github.md) and for a site under [Sites](settings/sites.md).
- "Not now" means that it asks next time. For a site that is the next time the program is started, because a program that is told no often tries again at once.
- Somebody not answering is not a no. The program waits, and everything that shows it says "waiting for you". See [Telling you things](desktop/telling.md).
- An AI can answer a question only if the person said it may when they let it in. It can never answer one about itself.
- A saved key goes only to the apps it was allowed for, as one of their settings, and never into a file that other programs can read. It is shown as its first four characters, some dots and its last four.
- An account is connected on the other site's own page, as [GitHub](settings/github.md) says. Only the person can press that, and we never see their password.
- An app's page is a stranger. A message from a page counts as coming from the app whose window it is in, whatever it claims, and pages can't change records or answer questions.
- What Harbour OS takes out of a page's own rules so that it can be shown here, as [Programs](programs.md) says, makes that page less guarded than its maker meant. The app's page in the Store says so.
- The Store says beside the sites that an app's maker names that nobody checks this.

## For the person alone

Some buttons, boxes and fields are for the person alone:

- a question's answers, unless they said otherwise when they let the AI in
- everything about accounts and keys, what `git` may do, and the [sites](settings/sites.md), also **Allow it through our server** in Activity
- letting an AI in, and **Stop it**
- **Try it** at an [AI](settings/ais.md), because it costs money
- making, naming, duplicating, opening, bringing back and deleting [workspaces](settings/workspaces.md), taking one over from another tab, and erasing everything
- the Assistant's chat. An AI that could write there would be giving orders in their name

Pressing or filling them in through [Controls](controls.md) with `use` or `press` gives an AI `not_allowed`, and a message that says to ask the person. Otherwise the rule above would be one `look` away from being useless.
