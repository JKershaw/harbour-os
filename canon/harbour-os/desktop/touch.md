# Touch

Which part of the screen owns which gesture, on Android and on computers with a touch screen. All of this is firm.

`touch-action` in CSS is a limit, not a style. An element gets only what it and everything around it allow, so one `none` high up stops scrolling in every terminal and page below it.

| Part | `touch-action` |
| --- | --- |
| The desktop, around everything | `pan-x pan-y` |
| The empty background, a separate layer behind the windows and never around them | `none` |
| A window's frame | leave it unset |
| Title bars and window edges | `none` |
| The dock | `pan-x` |
| Terminals | `pan-y` |
| The home screen's grid | `pan-y` |
| The row of cards in **Open** | `pan-x`, and pushing a card up closes it |
| The line between two apps | `none` |
| A page in a window | what the page says. One finger is the page's, and so are two |

- Nothing else on the desktop sets it. An app's page looks after itself.
- Only a press that starts on the empty background moves or zooms the desktop, except with the middle mouse button. The layer that holds the windows lets presses through, and each window catches its own.
- Every drag captures the pointer. It ends when the pointer is lifted, cancelled or lost.
- The page as a whole never bounces, never pulls to refresh, and leaves room for notches. Text can't be selected on the desktop, but can be inside windows, notices and error messages.
- What opens under a finger that is held stays when the finger is lifted, and lifting it presses nothing in there, however busy the computer is.
- Anything meant for a finger answers to a touch anywhere in a 44px square, even if it is drawn smaller. Window edges are the exception.
