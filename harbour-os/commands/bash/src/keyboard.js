// The keyboard of a terminal, for the shells that are typed into. Built from canon/harbour-os/commands.md: `bash` inside
// `bash` reads what is typed, as deep as one likes.
//
// A program has one keyboard, and can't have two readers of lines on it: the second one hears nothing. So there is one,
// and whichever shell is at its prompt takes the next line. Between lines it is let go, for what that line runs.

/** What `line` gives for a Ctrl+C at the prompt. */
export const CANCELLED = Symbol('cancelled');

let reader = null; let history = []; let ears = [];
const lines = []; let wake = null;
const heard = (line) => { lines.push(line); wake?.(); };

async function open() {
  const readline = await import('node:readline');
  reader = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: true, historySize: 1000, history });
  reader.on('history', (h) => { history = h; });
  reader.on('line', heard);
  // Ctrl+D. It ends the shell that is at the prompt, and the one below opens the keyboard again
  reader.on('close', () => { reader = null; heard(null); });
  reader.on('SIGINT', () => { process.stderr.write('^C\n'); reader.write(null, { ctrl: true, name: 'u' }); heard(CANCELLED); });
}

/** Shows the prompt and waits for a line. @returns the line, `CANCELLED`, or null at the end */
async function line(prompt) {
  for (const f of ears.splice(0)) process.stdin.on('data', f);
  process.stdin.setRawMode?.(true);
  if (!reader) await open();
  reader.setPrompt(prompt); reader.prompt();
  if (!lines.length && !process.stdin.readableEnded) { await new Promise((r) => { wake = r; }); wake = null; }
  const got = lines.shift() ?? null;
  // A command that was reading was given Ctrl+D. Node can't read that keyboard again, so this says why it leaves
  if (got === null && process.stdin.readableEnded) process.stderr.write("\nbash: the keyboard was ended with Ctrl+D, and can't be read again\n");
  // What a command reads from the keyboard is not for the prompt too
  reader?.pause();
  process.stdin.setRawMode?.(false);
  ears = process.stdin.listeners('data');
  for (const f of ears) process.stdin.removeListener('data', f);
  return got;
}

export const keyboard = { line };
