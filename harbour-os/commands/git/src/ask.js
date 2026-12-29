// Built from canon/harbour-os/commands/git.md and commands/desktop.md: `git` needs a key and nobody has set one. A
// program that the desktop started asks it for a key to this one project, and the desktop asks the person. Elsewhere
// there is nobody to ask.
//
// The request and the answer are files in `/home/me/.harbour-os/ask`, and ../../for-desktop.js is the other side. The token in the answer can only be
// read by this process, because it is locked with a key that the two agree on and that is never written down.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { x25519 } from './x25519.js';

/** `ask` beside `bin` and `lib`: this file is packed into `lib/git`. It doesn't go by HOME, which a script may have changed. */
const FOLDER = fileURLToPath(new URL('../../ask', import.meta.url));
const b64 = (bytes) => Buffer.from(bytes).toString('base64');

/**
 * @param {string} project `OWNER/PROJECT`
 * @param {boolean} send whether it wants to send to it, and not only read
 * @returns {Promise<string | null>} the token, or null if there is none to be had
 */
export async function askForToken(project, send, nonce = process.env.HARBOUR_ASK, folder = FOLDER) {
  if (!nonce) return null;
  // The desktop may not have made it.
  try { fs.mkdirSync(folder, { recursive: true }); } catch { return null; }
  const secret = randomBytes(32);
  const pub = b64(x25519(secret));
  // Over all of it, so that nobody can change what is asked for.
  const mac = createHmac('sha256', nonce).update(JSON.stringify([pub, project, send])).digest('base64');
  const name = path.join(folder, `${process.pid}-${randomBytes(6).toString('hex')}`);
  const gone = () => { for (const end of ['.new', '.req', '.ans']) fs.rmSync(name + end, { force: true }); };
  const stopped = (signal) => { gone(); process.exit(signal === 'SIGINT' ? 130 : 143); };
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stopped);
  try {
    // It gets its name when it is whole, so that nobody reads half of it.
    fs.writeFileSync(`${name}.new`, JSON.stringify({ pub, project, send, mac }));
    fs.renameSync(`${name}.new`, `${name}.req`);
    // A question waits as long as it takes.
    for (;;) {
      await new Promise((done) => setTimeout(done, 300));
      let answer;
      try { answer = JSON.parse(fs.readFileSync(`${name}.ans`, 'utf8')); } catch { continue; }
      if (!answer?.token) return null; // {"token":null} is a no
      const shared = createHash('sha256').update(Buffer.from(x25519(secret, Buffer.from(answer.pub, 'base64')))).digest();
      const key = await webcrypto.subtle.importKey('raw', shared, 'AES-GCM', false, ['decrypt']);
      const plain = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(answer.iv, 'base64') }, key, Buffer.from(answer.token, 'base64'));
      return new TextDecoder().decode(plain);
    }
  } finally {
    gone();
    for (const signal of ['SIGINT', 'SIGTERM']) process.removeListener(signal, stopped);
  }
}
