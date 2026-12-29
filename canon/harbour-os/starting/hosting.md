# Hosting

All of this is firm.

- The folder is called `harbour-os`. `npm install && npm run build` builds it, and `node server.js` serves it on the port in `PORT`, or 3000.
- Every answer has the headers `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`.
- `GET /stack` gives [Stack](../apps/stack.md), with the same headers as `/`. A request for the host `stack.harbour.cat` is sent on to `https://os.harbour.cat/stack`, whatever its path.
- The answer to `GET /` has the header `Origin-Trial`, with which Chrome gives the page [its tools for an AI](../controls/arriving.md#an-ai-in-the-browser-itself). Chrome gave this token to `https://os.harbour.cat`, where alone it counts, until 25 May 2027: `AmzkUeJCg15wu46AwIhbcsYeqKusS4FCDkIQj8164gDQ+K9iE0mJQWL+JwfTuSPRnqtUQ+sSkNwv6A9a8mZr6woAAABOeyJvcmlnaW4iOiJodHRwczovL29zLmhhcmJvdXIuY2F0OjQ0MyIsImZlYXR1cmUiOiJXZWJNQ1AiLCJleHBpcnkiOjE4MTEyMDMyMDB9`. At any other address it does nothing.
- Files with a hash in their name can be kept for a year. Everything else is checked again each time.
- `GET /api/version` gives `{ version }`: a short hash of what was built, which `status` gives too.
- Except on `localhost`, it has to be served over HTTPS.
- It needs no other server of ours and no database. The only secret is the one for [signing in with GitHub](../settings/github.md), and everything else works without it.
- It passes nothing on for anybody, except through [the relay](relay.md), if whoever runs it has switched that on.
- Each port of a program has an address of its own, `PORT--NAME.` in front of a domain, so that no page of a program can reach the desktop or another program's pages.
- `PAGES`, such as `*.os.example.net`, names the domain, which has to lead to this same server, over HTTPS. On `localhost` it isn't needed. `GET /node-in-a-tab/pages.json` gives `{ pages }`, that name or `null`.
- At these addresses the server gives only a small page and a service worker, both the runtime's, which fetch everything from the program.
- Without `PAGES` everything works but the pages of programs, and their windows say so.
- Its own address has no service worker. If the page finds itself under one, it removes it and the caches it made, and reloads, before doing anything else.
- Everything of ours that is kept in the browser has a name that starts with `harbour-os-3`. The runtime and the small AI's library keep things of their own.
- `npm run dev` serves it while it is being worked on.
