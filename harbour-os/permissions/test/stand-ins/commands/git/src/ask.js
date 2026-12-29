// A stand-in for the `git` side in the finished `commands`. See ../../for-desktop.js.
import { createDecipheriv, createHmac, diffieHellman, generateKeyPairSync, hash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { publicOf, rawOf } from '../../for-desktop.js';

/** Writes the request before it first waits, and gives the token, or null for a no. */
export async function askForToken(word, folder, { project = 'ada/site', send = false } = {}) {
  const own = generateKeyPairSync('x25519');
  const pub = rawOf(own.publicKey);
  const name = `${folder}/${randomUUID()}`;
  writeFileSync(`${name}.req`, JSON.stringify({ pub, project, send, mac: createHmac('sha256', word).update(JSON.stringify([pub, project, send])).digest('base64') }));
  while (!existsSync(`${name}.ans`)) await new Promise((done) => setTimeout(done, 10));
  const reply = JSON.parse(readFileSync(`${name}.ans`, 'utf8'));
  if (reply.token === null) return null;
  const key = hash('sha256', diffieHellman({ privateKey: own.privateKey, publicKey: publicOf(reply.pub) }), 'buffer');
  const sealed = Buffer.from(reply.sealed, 'base64');
  const open = createDecipheriv('aes-256-gcm', key, Buffer.from(reply.iv, 'base64'));
  open.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]).toString();
}
