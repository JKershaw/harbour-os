# The relay

A small part of the server that copies bytes between a program in the tab and a service that doesn't answer web pages, as the pack [Through a relay](../../packs/through-a-relay.md) says. It is off until whoever runs the server switches it on. All of this is firm.

- It is switched on by naming the hosts in `RELAY`, separated by commas: `RELAY=platform.claude.com,api.anthropic.com`. Without `RELAY`, or with an empty one, nothing is connected and no word is given.
- When it's on, it also goes to every host that the apps on [our own list](../apps/list.md) name as one that refuses web pages, so that a new app brings its sites along and nobody has to change the server. Only services where everybody needs an account or a key of their own belong there.
- For anybody who opens the page it connects to these two kinds and to nothing else, always on port 443.
- `GET /relay/` gives `{ hosts }`, a list that is empty when it is off.
- **For the owner of the server** it goes to other hosts too, so that a new site needs no change here. `OWNER` names their GitHub account. Without `OWNER` nobody gets more. A stranger could otherwise use our server for whatever they like, in our name.
- Our page can send the token of the account that is [connected](../settings/github.md) along with its request for a word, as `{ token }`. The server asks GitHub whose it is, keeps nothing of it, and gives the owner a word that is good for every host.
- Anybody else gets one for the server's own hosts, which are those in `RELAY` and those of the apps, and so does the owner without a token.
- **Whatever the word,** it never connects to a computer in the server's own network. It looks up the host's name itself, refuses if any address it finds is private, local or reserved, in IPv4 or IPv6, and connects to the very address it has looked at.
- An address in numbers isn't a name and is refused too.
- `POST /relay/word` gives `{ word, ends, owner }` to our own page, `owner` being `true` if that word is good for every host, and 403 to any other. Only with such a word does the relay open a connection.
- A word is good for a day, and after a restart of the server the old ones aren't good any more, and the page gets a new one by itself.
- No program needs the word, so none can find it. Only which hosts there are stands in `/home/me/.harbour-os/relay.json`, as `{ hosts }`, so that an error can say what is missing.
- The connection is a WebSocket at `/relay/?to=HOST&word=WORD`. What comes back is numbered, as the pack says. With `&count=1`, which our programs use, both sides also say how much they have dealt with, so that neither sends more than the other can take.
- One address may have 20 connections at once, and all together 200. Behind Railway the visitor's address is in `X-Real-IP`. Anywhere else nobody can be believed who writes that, so the address of the connection counts.
- A connection on which nothing has moved for 5 minutes is ended, and so is one that is older than an hour, because an AI may think for minutes before it says anything, and its answer may take many more.
- When one side is slow, the relay waits for it and doesn't pile up what the other sends.
- `GET /relay/connect.js` gives the page's side, the module that [the runtime](../runtime.md) takes: `connect(host)` opens such a connection and gives `{ readable, writable }`, with what is inside the encryption.
- It gets the word from our page, which asks for a new one when the relay answers that the old one isn't good.
- Programs run at another origin than our page, so this file and those beside it may be fetched from any origin. They hold nothing private.
- For `git` to send anything to GitHub, `github.com` has to be among the hosts.
- It writes down how many connections there were to each of the server's own hosts, and how many to all others together, once an hour if there were any, and nothing else: no addresses, no words, no bytes.
- The encryption of the page's side is rustls, compiled to WebAssembly from a few lines of ours that lie next to it with their `Cargo.lock`. What was compiled is kept with the code, so that nobody needs Rust to build Harbour OS.
- A certificate that isn't right ends the connection. Certificates of one's own count if they are in `NODE_EXTRA_CA_CERTS`, as in Node.
- `TEST_RELAY=HOST=127.0.0.1:PORT`, separated by commas, puts other places behind the hosts, for trying it out. `TEST_GITHUB=ADDRESS` does the same for GitHub. The server refuses to start with either of them when `NODE_ENV` is `production`.

Whoever uses this trusts our server in one thing all the same: it is what delivers the page, and the encryption comes with the page.
