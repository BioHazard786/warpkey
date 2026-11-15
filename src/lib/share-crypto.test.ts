import { describe, expect, it } from "vitest";

import { decryptShare, encryptShare } from "./share-crypto";

describe("share crypto", () => {
  it("round-trips unicode and large payloads", async () => {
    const text = `pässwörd 🔑 ${"x".repeat(60_000)}`;
    const { key, ...blob } = await encryptShare(text);
    await expect(decryptShare(blob, key)).resolves.toBe(text);
  });

  it("uses a fresh key and iv every time, and the key is URL-safe", async () => {
    const [a, b] = await Promise.all([
      encryptShare("same"),
      encryptShare("same"),
    ]);
    expect(a.key).not.toBe(b.key);
    expect(a.iv).not.toBe(b.iv);
    expect(a.key).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  });

  it("does not leak the plaintext into the ciphertext", async () => {
    const { ciphertext } = await encryptShare("hunter2-hunter2");
    expect(atob(ciphertext)).not.toContain("hunter2");
  });

  it("fails with the wrong key or tampered ciphertext", async () => {
    const one = await encryptShare("secret");
    const two = await encryptShare("other");
    await expect(decryptShare(one, two.key)).rejects.toThrow(/./u);
    const flipped = {
      ...one,
      ciphertext: `${one.ciphertext.startsWith("A") ? "B" : "A"}${one.ciphertext.slice(1)}`,
    };
    await expect(decryptShare(flipped, one.key)).rejects.toThrow(/./u);
  });

  it("rejects a malformed key", async () => {
    const { key: _key, ...blob } = await encryptShare("secret");
    await expect(decryptShare(blob, "short")).rejects.toThrow(/./u);
  });
});
