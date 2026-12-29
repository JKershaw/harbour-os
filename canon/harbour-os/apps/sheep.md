# Sheep

A small game for when you need a break. Bring the sheep home before it gets dark.

- You are the shepherd. You stand still and whistle, and the dog does the running.
- The sheep wander, keep together, and run from the dog when it comes close. Get all of them through the gate.
- One round takes from half a minute to two minutes, and the first field less. It is calm, and a little funny. Losing is not a disaster. It gets dark, the sheep sleep where they are, and you try again tomorrow.
- There is nothing to read first: the first field teaches one whistle at a time, when it is first useful.

## The whistles

The three that shepherds use. Their names, what they do and their keys are firm.

| Whistle | What the dog does | Key |
| --- | --- | --- |
| Come-bye | Runs round the sheep clockwise | Q or 1 |
| Away to me | Runs round them the other way | W or 2 |
| Walk up | Goes straight towards them | E or 3 |

- The dog does it for as long as you hold the whistle. When you let go, it lies down and watches.
- It works on the largest group that isn't home yet, and a faint ring shows which one that is. When it has rested for a second and a half it chooses again. So letting go is a move too.
- It never runs into the pen.
- Three large buttons under the field do the same, for a mouse or a finger. They light up while they are held, also when a key is. They show their keys only where there is a keyboard.
- Each whistle has a sound: Come-bye is high, Away to me is lower, Walk up is short and the highest. There is a small sound for each sheep that is home, and a little tune for the last one. All of it is made in code. A button turns the sound off, and that is remembered.

You can also lead the dog yourself, with the mouse, a finger or the arrow keys. It is chosen in the menu, and has best days of its own.

## The dogs

| Dog | Runs | Circles at | Walks up to | Sheep run from it at | Feels |
| --- | --- | --- | --- | --- | --- |
| Border Collie | 80 | 48 | 20 | 56 | Good at everything. The one you start with |
| Corgi | 66 | 38 | 16 | 48 | Slow, turns quickly, scatters the sheep less |
| Kelpie | 92 | 56 | 24 | 62 | Fast, in wide curves, and runs too far |

- The numbers are from the first game, where the field was 280 wide and 210 high, and speed is per second. They are a place to start. How it feels decides.
- Each looks different: the Corgi is short with upright ears, the Kelpie is slim and brown.
- You can change dogs at any time, also in the middle of a round, and the last one is remembered.

## The fields

- Each field has a few more sheep, or something new: a stream, a stubborn one, some wind.
- The menu lists the fields you have reached, and any of them can be played again.
- There is also an open field, where it never gets dark, with 5, 7, 10 or 15 sheep.
- R starts the round again.

## The best days

- The five fastest times on each field, and for each number of sheep on the open one. Each has three letters that you choose, and the dog.
- They are kept in a file in its own folder.

## How it is made

- It [looks](../desktop/look.md) like the rest of Harbour OS: quiet colours, soft shadows, light and dark. The sheep are drawn in code, with no pictures from elsewhere.
- It fits any window from 320 by 320. In one that is wide and low, such as a phone held sideways, the field has the whole height and the buttons stand beside it.
- It rests when nobody can see it, its clock and the evening too, and goes on where it was.
- It is an ordinary [app](../apps.md) and an example of one: a folder with a `package.json` and a small server that needs no packages. That is firm. So is reading the port from `PORT`.
