// X25519 (RFC 7748), written out because WebContainers can't make keys of any kind. Used by `git` and by the desktop
// to agree on a key over files that other programs can read. See ask.js. It does not run in constant time, which
// nobody in the workspace is placed to measure from another program.
const P = (1n << 255n) - 19n;
const mod = (a) => ((a % P) + P) % P;
const read = (bytes) => bytes.reduceRight((n, b) => (n << 8n) | BigInt(b), 0n);
const write = (n) => Uint8Array.from({ length: 32 }, (_, i) => Number((n >> BigInt(8 * i)) & 255n));
const pow = (base, e) => { let r = 1n; for (; e; e >>= 1n) { if (e & 1n) r = mod(r * base); base = mod(base * base); } return r; };

/** @param {Uint8Array} secret 32 random bytes @param {Uint8Array} [point] the other side's public key */
export function x25519(secret, point = write(9n)) {
  const k = (read(secret) & ((1n << 254n) - 8n)) | (1n << 254n);
  const u = read(point) & ((1n << 255n) - 1n);
  let [x2, z2, x3, z3, swap] = [1n, 0n, u, 1n, 0n];
  for (let t = 254n; t >= 0n; t--) {
    const bit = (k >> t) & 1n;
    if (swap ^ bit) [x2, x3, z2, z3] = [x3, x2, z3, z2];
    swap = bit;
    const a = mod(x2 + z2);
    const aa = mod(a * a);
    const b = mod(x2 - z2);
    const bb = mod(b * b);
    const e = mod(aa - bb);
    const da = mod((x3 - z3) * a);
    const cb = mod((x3 + z3) * b);
    x3 = mod((da + cb) * (da + cb));
    z3 = mod(u * mod((da - cb) * (da - cb)));
    x2 = mod(aa * bb);
    z2 = mod(e * (aa + 121665n * e));
  }
  if (swap) [x2, z2] = [x3, z3];
  return write(mod(x2 * pow(z2, P - 2n)));
}
