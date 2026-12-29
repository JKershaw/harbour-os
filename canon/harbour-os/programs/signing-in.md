# Signing in from a program

Many programs in a terminal sign somebody in through the browser. They open a page of the service, and at the end that page sends the browser back to a small server that the program runs on `localhost`. Here `localhost` means two computers: for the program it is the one in the tab, and for the browser the real one. So the way back leads nowhere, unless Harbour OS helps.

- An address that a program opens is such a sign-in if a value in it, usually `redirect_uri`, is itself an address on `localhost` or `127.0.0.1` with a port.
- That port isn't a page. It gets no window, and nothing slides over the terminal, because what the program says there is what the person needs next.
- Most programs open the port first and the address a moment later. So such a port [waits half a second](../programs.md#whose-page-is-it), and if it turns out to be the way back, nothing slides.

## With a code

- Many such programs make two addresses for the same sign-in: one that comes back to `localhost`, which they open, and one whose page shows a code at the end, which they print in the terminal for whoever has no browser there. The second one is what works here.
- It is known by its `state`, which is the same in both. A program prints it up to some seconds later, and broken over several lines where the terminal ends.
- The address doesn't open by itself, because whoever is taken to another tab doesn't read what this one says. Under the terminal, and never over it, a strip comes at once: "`NAME` wants you to sign in at `claude.ai`."
- As soon as the printed address is there, it goes on: "At the end you get a code. Copy it, come back and paste it here."
- With it is **Open the page**, which stands there from the start, can be pressed as soon as it is known which page it is, and opens a new tab. After that come a field, **Finish signing in** and **Open the page again**.
- The code is typed into the terminal, as if it had been pasted there, with Enter after it. Whoever pastes it there themselves has done the same, and the strip goes.
- Some codes end with `#` and the `state` of the sign-in. If that is another one, or only a part of it, nothing is typed, and the strip says that the code isn't whole or belongs to another sign-in.

## Without one

- If no such address has come after 8 seconds, the strip goes on differently: "At the end, your browser may say that it can't reach localhost. That is all right: copy the address of that page, come back and paste it here." Its button opens the first address.
- If the other one comes after all and nobody has pressed anything yet, it changes to that.
- What is pasted counts only if it is an address on `localhost` or `127.0.0.1` with that port. Harbour OS then asks the program for exactly that, from inside the runtime, as the browser would have. An address of that kind counts in the first case too.
- If the program is content, the strip says so and goes. If not, it stays, and says what the program answered.
- Anything else that is pasted gets a sentence about what is needed.

## In both cases

- The strip goes when the program closes the port or ends, and can be sent away.
- The address and the code are covered up for a quarter of an hour, wherever they would show. They aren't kept, aren't in Activity, and no answer to an AI holds them.

## The last step

At the end the program itself asks the service for its key. Some services refuse that to a web page, and every program here runs inside one. Some refuse web pages later as well, when the program works with its key.

If our server has a [relay](../starting/relay.md), the requests go through it. It is encrypted in the tab and only opened by the service, so neither our server nor anybody else on the way can read it.

- What a program asks of the hosts that the relay names goes this way, all of it. For Claude these are `platform.claude.com` and `api.anthropic.com`, so what somebody writes to Claude and what it answers goes through it too.
- Without a relay everything goes straight there, as far as the service answers web pages. The strip says beforehand if this service doesn't. When [the sites](../settings/sites.md) are set to **None**, nothing goes there, and the strip says that this is why, and leads to the setting.
- The request arrives as the program wrote it, with nothing added and nothing left out, just as from a computer. In particular it has no `Origin`, because programs don't send one.
- An answer that comes in pieces reaches the program piece by piece.
- Only programs use it. What our own pages ask, such as the Assistant, is asked by a web page and goes straight, with its `Origin`.
- When a program gives up on an answer, the connection ends at once, and the service hears of it.
- No program is changed for it. [The runtime](../runtime.md) leads these requests there, whichever way a program makes them. The program gets the same answer as on a computer, errors included.
- The strip says it before anybody signs in: "What `NAME` asks Anthropic goes through our server. It is encrypted from this tab to Anthropic, so our server can't read it."
- If the server has no relay, the strip says that instead: "This can't be finished here: `platform.claude.com` doesn't answer web pages. With an API key it works." The button stays, because a service may change its mind.
- If the relay can't be reached, or refuses, the program gets an error that says so in words, and not one about certificates or a closed connection.
