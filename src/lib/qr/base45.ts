/**
 * Base45 (RFC 9285). Turns bytes into characters from the QR alphanumeric set,
 * which QR codes store at 5.5 bits per character instead of 8 in byte mode.
 *
 * Every 2 bytes become 3 characters, and a final odd byte becomes 2. Within a
 * group the least significant digit comes first. The largest 3-character group
 * is 65535 = "FGW" and the largest 2-character group is 255 = "U5", so encoded
 * text never ends in a space and trimming it is safe.
 */

export const BASE45_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

const VALUE = new Map<string, number>([...BASE45_ALPHABET].map((ch, i) => [ch, i]));

export class Base45Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Base45Error";
  }
}

export function encodeBase45(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  for (; i + 1 < bytes.length; i += 2) {
    let n = bytes[i] * 256 + bytes[i + 1];
    const c = n % 45;
    n = (n - c) / 45;
    const d = n % 45;
    const e = (n - d) / 45;
    out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d] + BASE45_ALPHABET[e];
  }
  if (i < bytes.length) {
    const n = bytes[i];
    out += BASE45_ALPHABET[n % 45] + BASE45_ALPHABET[Math.floor(n / 45)];
  }
  return out;
}

export function decodeBase45(text: string): Uint8Array {
  if (text.length % 3 === 1) throw new Base45Error("Base45 text has a stray character at the end");
  const out = new Uint8Array(Math.floor(text.length / 3) * 2 + (text.length % 3 === 2 ? 1 : 0));
  const digit = (i: number) => {
    const v = VALUE.get(text[i]);
    if (v === undefined) throw new Base45Error(`Not a Base45 character: ${JSON.stringify(text[i])}`);
    return v;
  };
  let o = 0;
  let i = 0;
  for (; i + 2 < text.length; i += 3) {
    const n = digit(i) + digit(i + 1) * 45 + digit(i + 2) * 2025;
    if (n > 0xffff) throw new Base45Error("Base45 group is out of range");
    out[o++] = n >> 8;
    out[o++] = n & 0xff;
  }
  if (i < text.length) {
    const n = digit(i) + digit(i + 1) * 45;
    if (n > 0xff) throw new Base45Error("Base45 group is out of range");
    out[o++] = n;
  }
  return out;
}
