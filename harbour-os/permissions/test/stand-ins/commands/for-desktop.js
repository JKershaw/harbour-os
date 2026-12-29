// A stand-in for the finished `commands/for-desktop.js`, for tests where that part isn't next to this folder.
// Same two functions, with a sealing of its own. Not part of the build, and no proof of the real `git`.
import { createCipheriv, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, hash, randomBytes } from 'node:crypto';

const parse = (request) => JSON.parse(Buffer.from(request).toString());
const macOf = ({ pub, project, send }, word) => createHmac('sha256', word).update(JSON.stringify([pub, project, send])).digest('base64');
export const publicOf = (pub) => createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: Buffer.from(pub, 'base64').toString('base64url') }, format: 'jwk' });
export const rawOf = (key) => Buffer.from(key.export({ format: 'jwk' }).x, 'base64url').toString('base64');

export async function isFrom(request, word) {
  try {
    const { pub, project, send, mac } = parse(request);
    return mac === macOf({ pub, project, send }, word) ? { project, send } : null;
  } catch {
    return null;
  }
}

export async function answer(request, token) {
  if (token === null) return JSON.stringify({ token: null });
  const own = generateKeyPairSync('x25519');
  const key = hash('sha256', diffieHellman({ privateKey: own.privateKey, publicKey: publicOf(parse(request).pub) }), 'buffer');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const sealed = Buffer.concat([cipher.update(token), cipher.final(), cipher.getAuthTag()]);
  return JSON.stringify({ pub: rawOf(own.publicKey), iv: iv.toString('base64'), sealed: sealed.toString('base64') });
}
