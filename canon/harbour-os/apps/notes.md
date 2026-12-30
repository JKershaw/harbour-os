# Notes

A small app for a shopping list, or for anything else that you don't want to forget.

- It opens on the note used last. The first time it is an empty one, ready for writing. Nothing asks for a name or a place.
- What you write saves itself, and a small word says so. The first letter after a pause is saved at once, and what follows at the latest a second after the last letter. The word says "Saving" from the first letter on, so nobody is told that something is safe when it isn't yet. If it can't be saved, the word says "Not saved" and why, and it is tried again every second. There is no button for it. Going away, closing the window or reloading never loses a letter that was there a second before, as long as it could be saved.
- Closing the window or the tab in the middle of saving loses nothing, however long the note is, also one of 200,000 letters.
- The first line is the note's title.
- **List** turns the line you are in, or all the lines you have chosen, into lines with a box to tick, and back. Enter begins the next box, and Enter in an empty one ends the list.
- A ticked line stays where it is, paler and struck through. A line that is too long goes on under its words, and not under its box.
- **Take away the ticked ones** appears as soon as there is one, and for twenty seconds a line offers to put them back.
- After Undo has brought the taken lines back, **Put them back** still stands for its twenty seconds and brings back only what is missing, so no line is there twice.
- All notes stand in a list, the one changed last at the top, with the title and the beginning of the text. Above it are **New note** and a field that finds words in all of them. In a wide window the list stands beside the note. In a narrow one, as on a phone, one sees either the list or the note, and an arrow leads back.
- **Delete** takes a note away at once, and for ten seconds a line offers to put it back. An empty note that was begun here goes by itself when you leave it.
- **Download** gives the note to the real computer or phone as a text file, named after its title and ending in `.txt`. Its boxes are ☐ and ☑ there.

## The files

- Each note is a Markdown file in the folder `notes` in the app's own folder, named after its title. A line with a box is written `- [ ] Milk`, and `- [x] Milk` when it is ticked. That is firm, so that Files, a program or an AI can read and write them too.
- Opening a note and leaving it never changes its file. A line with a box that came with an indent, or with `*` instead of `-`, keeps them when it is ticked or written in.
- If a title is changed in Notes, the file gets the new name. Until then, a file that something else put there keeps the name it came with. A `.txt` stays a `.txt`. Two notes with the same title have a number behind the second one. What a file name can't hold is left out.
- When something else changes a file, the open note shows it within two seconds. If you wrote in it during the last two seconds, nothing of either is lost, also when the app is saving at that very moment: yours stays, and the other becomes a note of its own beside it, whose title says so.
- A file that something else is still writing isn't touched until it hasn't changed for a second, so that it is never kept half.
- Any `.md` or `.txt` file that is put into the folder is a note.
- If something else deletes the open note, or takes out of it what stood there, a line offers for ten seconds to put it back. That brings back only what is missing, and what the other wrote in the note stays. A note that is being written at that moment isn't deleted.
- A file that something else renames counts as deleted, and putting it back makes a second copy beside the renamed one.

## How it is made

- It [looks](../desktop/look.md) like the rest of Harbour OS, light and dark, with letters large enough to write with a finger. Everything can be reached with the keyboard.
- To a screen reader each box is a checkbox: it says the words of its line and whether it is ticked. Ticking or unticking it there does what a click does, in the note, in its file and in the count.
- When a box has the focus, Space ticks or unticks it, as with any checkbox.
- It fits any window from 320 by 320. With a phone's keyboard up, the line that is being written stays in sight.
- It is an ordinary [app](../apps.md): a folder with a `package.json` and a small server that needs no packages and reads its port from `PORT`. That is firm. Its `id` is `notes`, and it says about itself "Lists, and what you don't want to forget".
- The page never puts what somebody wrote into the page as HTML.

- When a note has boxes I can see how many are left to tick. When all are ticked it says ‘All done’. With no boxes no count is shown. The count belongs to the view and never becomes part of the note.
- After I tick a box, Undo puts the note exactly as it was, including the count.
- Ctrl or Cmd+Z undoes and Ctrl or Cmd+Shift+Z redoes, wherever the focus is in Notes while the note is shown, except in the field that finds words, which keeps its own.
- One Undo takes back one tick, one Enter or one paste, or the words typed since the last pause of a second.
- Undo takes back only what was done in the note since it was opened, and never what something else wrote into it.
