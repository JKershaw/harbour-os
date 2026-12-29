# Our own list

Each of these was installed and opened in Harbour OS, and [what has been tried](works-here.md#what-has-been-tried) says when and how far. Their entries can hold words to add after the command, which the person can change later.

It stands in five groups, each under its name, in this order:

| Group | What is in it |
| --- | --- |
| AI that codes | Claude Code, Pi, Kimi Code |
| Projects | Canon, Harbour |
| Notes and slides | TiddlyWiki, Marp, and Notes |
| Building blocks | Node-RED, JSON Server, HTTP Server, and Hello |
| For a break | Doom, and Sheep |

- Above the list the names of the groups stand in one row, after **All**. Pressing one shows only that group. The row moves sideways when it doesn't fit, as on a phone, and which one was chosen is forgotten when the Store is closed.
- What came with Harbour OS is shown in its group only when it has been uninstalled, as [Apps](../apps.md#what-can-be-done-with-an-app) says. A group with nothing in it isn't shown.
- An app that is installed already stays in its group, with **Open** as its button.

| Name | Source and words | What people see |
| --- | --- | --- |
| Claude Code | `npm:@anthropic-ai/claude-code@2.1.112`, started in `/home/me` | A coding agent in a terminal, with an Anthropic API key or a Claude subscription |
| Pi | `npm:@earendil-works/pi-coding-agent@1.11.0`, its command `pi`, started in `/home/me` | A coding agent in a terminal that works with many AI services, with a key or a plan you already pay for |
| Kimi Code | `npm:@moonshot-ai/kimi-code@2.11.0`, its command `kimi`, started in `/home/me` | Moonshot's coding agent in a terminal, with a Kimi account or a key from its platform |
| Harbour | `npm:@jkershaw/harbour`, `--no-open` | A place for tasks and notes, for people and agents. An OpenRouter key adds its AI features |
| TiddlyWiki | `npm:tiddlywiki`, `notes --listen port=PORT`, after `notes --init server` once | A notebook that links to itself. Every note is a file |
| Node-RED | `npm:node-red`, with its port and its data folder | Connect services and small programs by drawing lines |
| Marp | `npm:@marp-team/marp-cli`, `-s slides`, and a small example in that folder, because without any slides it only prints its help | Slides from Markdown files |
| JSON Server | `npm:json-server`, and a small example file | A pretend web service from one file, for trying out a front end |
| HTTP Server | `npm:http-server` and the home folder | Shows a folder as a website |
| Canon | `npm:@jkershaw/canon`, started in `/home/me` | A project as a picture to fly into, with its description, and how far each line of it is true |
| Doom | Our own, with `npm:@nicejsisverycool/tizendoom@0.1.6` | The first episode of the game from 1993, with keys or two thumbs |

- They are installed without a question, because we have tried them.
- `PORT` in TiddlyWiki's words is what it says: TiddlyWiki reads the variable of that name.
- An entry may name a command to run once after installing, for an app that has to prepare its folder.
- An entry may also name the folder its program starts in, and its settings, in [the same form as any app's](../apps.md#what-an-app-can-say-about-itself).
- An entry with a version in its source stays at that version. Its page in the Store says why, and offers no update.

- An entry of an AI says what it is `good_for`, and in `signed_in` by which settings or files one sees that somebody is signed in. Files are found by signing in and looking, and never by reading what is in them.

| | `good_for` | Settings that sign it in |
| --- | --- | --- |
| Claude Code | `files`, `jobs`, `checking` | `ANTHROPIC_API_KEY` |
| Pi | `files`, `jobs`, `checking` | any of its five |
| Kimi Code | `files`, `jobs`, `checking` | none, one signs in to it inside |

**Claude Code** needs these things:

- It stays at 2.1.112. That is the last version written in JavaScript. Later ones are native programs, which can't run here.
- Its setting is `ANTHROPIC_API_KEY`, a secret, and it is optional. Without one, Claude Code starts and says itself that nobody is signed in. How somebody signs in is between them and Claude Code, and we never stand in the way of it.
- Its own `/login` works: [a strip](../programs/signing-in.md) opens Anthropic's page and takes the code, and the last step goes [through the relay](../starting/relay.md), encrypted from the tab to Anthropic. The owner signed in that way with a real subscription on 24 December 2026.
- With an account at the Console, signing in makes an ordinary key, and Claude Code uses that.
- What it asks Anthropic afterwards goes through the relay as well. For some accounts Anthropic answers a web page with 401, "CORS requests are not allowed for this Organization because of its settings", whether somebody signed in or has a key. The owner's was one of them, on 24 December 2026. [Anthropic's page](https://platform.claude.com/docs/en/manage-claude/authentication) says that this concerns only requests with an `Origin`, as a browser sends them, and that they should come from a server instead.
- Through the relay, Claude Code's requests are its own again, and it has never sent an `Origin`.
- Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) let somebody sign in to the unmodified Claude Code with their own subscription, also where somebody else hosts it, and ask whoever hosts it to accept the Commercial Terms. They say nothing about relays. The owner read this and decided it on 24 December 2026.
- If a key is filled in as well, Claude Code uses the key and not the subscription. So whoever wants the subscription leaves that field empty.
- We have no field for a subscription's token, because Anthropic doesn't allow other products to collect such things, keep them or hand them on.
- Its page in the Store says first how to sign in with a subscription: start it, type `/login`, open the page, and paste the code. Then it says how to get a key, and that only one of the two is needed.
- With a relay the page also says that what Claude Code asks Anthropic goes through our server, encrypted, so that our server can't read it. Without one it says that signing in can't be finished here.
- At its first start it checks two addresses that refuse web pages, and gives up. So if `/home/me/.claude.json` isn't there, installing writes it with `{ "hasCompletedOnboarding": true }`. Its programs always get `DISABLE_AUTOUPDATER=1`.
- It asks two questions of its own, whether to trust the folder and whether to use the key. Those are for the person, and we don't answer them. The second one suggests "No", so its page in the Store says to choose "Yes".

**Pi** starts without a key and says itself how to get one: `/login`, or a variable for each service.

- Its settings are `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `MOONSHOT_API_KEY`, `GEMINI_API_KEY` and `OPENAI_API_KEY`, all secret and all optional. Its page in the Store says that one is enough, that OpenRouter's reaches the most models, some of them free, and where to get it. These five services answered a web page's first question on 24 December 2026, and so did Qwen, Groq, Mistral, Cerebras and xAI. Z.ai didn't.
- Its programs always get `PI_SKIP_VERSION_CHECK=1`, because it stays at the version we have tried.
- It looks for `fd`, a native program for finding files, and can't fetch it here. It says so once and works without.
- Tried on a phone screen with a made-up key: OpenRouter answered that there is no such user. With a real key nobody has tried it yet, and none of the plans that one signs in to.
- Its page in the Store doesn't offer it for a Claude subscription, because Anthropic doesn't allow that in other programs than its own.

**Kimi Code** asks whether the folder can be trusted, and then for `/login`, where one chooses between signing in to Kimi and a key from Kimi's platform.

- Kimi has two services, one for mainland China and one for everywhere else, each with addresses of its own: `auth.kimi.com` and `api.kimi.com`, and `auth.kimi.ai` and `api.kimi.ai`. An account belongs to one of them, and `kimi login --region global` signs in to the second.
- Its page in the Store has two buttons that open the terminal with the one or the other already started, the one for everywhere else first, and says how to use a key instead.
- In both, the address for signing in answers web pages, and the one for the AI doesn't. So `api.kimi.ai` and `api.kimi.com` are among its sites, and belong to those that our own apps need in [the sites](../settings/sites.md). The page says before installing that this goes through our server, encrypted, and that it's meant for one's own account and not for sharing one.
- Kimi's rules, as they were read on 27 December 2026, allow the official program with one's own account from behind a network that passes it on. Our relay passes on what the program wrote as it is.
- They forbid sharing an account with others, changing what the program says it is, and running it by scripts with a membership. For anything but personal use they point to a key from the platform.
- Nobody has tried it with a real key yet.

**Canon** opens on the list of projects when there is none in the folder it was started in.

- A project that was fetched with `git clone` opens as a folder, a private one too. By its address on GitHub none opens in here yet, and the app says so.
- Having an AI build something needs [an AI that takes on jobs](../settings/ais.md), such as Claude Code, signed in or with a key.

**Harbour** has one setting, `OPENROUTER_API_KEY`, which is secret and optional. It keeps its data in `/home/me/.harbour`. Its page forbids being shown inside another page, and [Programs](../programs.md) says what we do about that.
