# Look

Calm and light, with one accent colour. Depth comes from soft shadows and not from colour.

- It follows the system's light or dark setting until the person chooses one.
- Every colour, corner and shadow below has one name in one list. Using a name that isn't in the list stops the build.

| | Light | Dark |
| --- | --- | --- |
| Desktop | `#f0f1f3` | `#0f1117` |
| Window | `#ffffff` | `#1a1d27` |
| Title bar and dock | white at 85% | `#0f1117` at 85% |
| Raised parts | `#f0f1f3` | `#2a2d3a` |
| Text | `#1a1d27` | `#e4e4e7` |
| Muted text | `#6b7280` | `#9ca3af` |
| Border | `#d1d5db` | `#2a2d3a` |
| Accent, a teal | `#0d9488` | `#2dd4bf` |
| Good | `#16a34a` | `#4ade80` |
| Warning | `#d97706` | `#f5bf4f` |
| Bad | `#dc2626` | `#ff5f57` |

- The desktop has no picture, only a very faint grid of 48-pixel squares that moves and zooms with it.
- Shadows are black and soft. Windows: 4px down, 24px of blur, at 10% (40% in the dark). Panels over everything: 16px down, 64px of blur, at 15% (60% in the dark).
- Corners: 12px on panels and cards, 8px on windows and buttons, 10px on dock tiles, 4px on small parts. Labels, numbers and filters may be as round as they are high. Borders are 1px and faint.
- The dock is slightly see-through with a 20px blur. Windows are solid, title bars too: their colour is laid over the window's.
- Text is the system's own sans-serif. Paths, commands and addresses are in the system's monospace, except in titles and notices. Only the Welcome screen has a serif headline.
- Movement is short and always means something. A window fades in while growing from 96%, in 0.2 seconds. A page slides over its terminal in 0.35 seconds. Nothing is animated while the person is dragging.
- The desktop makes no sounds. An app may.
- Apps' pages and terminals follow the desktop's light or dark, at the start and when it changes. For a page, set `color-scheme` on its frame, and the page sees it through `prefers-color-scheme` as usual.
