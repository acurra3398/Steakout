import { describe, expect, it } from "vitest";
import { BASE45_ALPHABET, Base45Error, decodeBase45, encodeBase45 } from "./base45";
import { rng } from "./test-fixtures";

const enc = (s: string) => encodeBase45(new TextEncoder().encode(s));
const dec = (s: string) => new TextDecoder().decode(decodeBase45(s));

describe("base45", () => {
  it("matches the RFC 9285 examples", () => {
    expect(enc("AB")).toBe("BB8");
    expect(enc("Hello!!")).toBe("%69 VD92EX0");
    expect(enc("base-45")).toBe("UJCLQE7W581");
    expect(enc("ietf!")).toBe("QED8WEX0");
    expect(dec("QED8WEX0")).toBe("ietf!");
    expect(dec("%69 VD92EX0")).toBe("Hello!!");
  });

  it("handles the edges", () => {
    expect(encodeBase45(new Uint8Array())).toBe("");
    expect(decodeBase45("")).toEqual(new Uint8Array());
    expect(encodeBase45(new Uint8Array([0xff, 0xff]))).toBe("FGW");
    expect(encodeBase45(new Uint8Array([0xff]))).toBe("U5");
    expect(encodeBase45(new Uint8Array([0, 0]))).toBe("000");
    expect(decodeBase45("FGW")).toEqual(new Uint8Array([0xff, 0xff]));
  });

  it("round-trips every byte value and random data of every length", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(decodeBase45(encodeBase45(all))).toEqual(all);

    const rand = rng(45);
    for (let len = 0; len < 400; len++) {
      const bytes = Uint8Array.from({ length: len }, () => Math.floor(rand() * 256));
      const text = encodeBase45(bytes);
      expect(text.length).toBe(Math.floor(len / 2) * 3 + (len % 2) * 2);
      expect([...text].every((ch) => BASE45_ALPHABET.includes(ch))).toBe(true);
      expect(text.endsWith(" ")).toBe(false);
      expect(decodeBase45(text)).toEqual(bytes);
    }
  });

  it("rejects text that isn't valid Base45", () => {
    expect(() => decodeBase45("GGW")).toThrow(Base45Error); // 65536
    expect(() => decodeBase45("ZZZ")).toThrow(Base45Error);
    expect(() => decodeBase45("ZZ")).toThrow(Base45Error); // 1610 > 255
    expect(() => decodeBase45("A")).toThrow(Base45Error); // stray character
    expect(() => decodeBase45("BB8A")).toThrow(Base45Error);
    expect(() => decodeBase45("bb8")).toThrow(Base45Error); // lowercase
    expect(() => decodeBase45("BB#")).toThrow(Base45Error);
  });
});
