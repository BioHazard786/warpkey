import { describe, expect, it } from "vitest";

import {
  decryptShare,
  encryptShare,
  generatePin,
  pinProblem,
  pinProofFor,
} from "./share-crypto";
import { formatShareText } from "./share-text";
import vector from "./share-vector.json";

describe("share crypto", () => {
  // The Android port is tested against this same file, so the two can't drift.
  it("matches the shared test vector", async () => {
    expect(formatShareText(vector.credential, vector.secret)).toBe(
      vector.plaintext
    );
    await expect(decryptShare(vector, vector.key)).resolves.toBe(
      vector.plaintext
    );
  });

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

  describe("with a PIN", () => {
    it("matches the shared PIN vector", async () => {
      const { pinned } = vector;
      await expect(
        pinProofFor(pinned.key, pinned.pin, pinned.pinSalt)
      ).resolves.toBe(pinned.pinProof);
      await expect(
        decryptShare(pinned, pinned.key, {
          pin: pinned.pin,
          pinSalt: pinned.pinSalt,
        })
      ).resolves.toBe(vector.plaintext);
    });

    it("needs both the link's key and the PIN", async () => {
      const { key, pinProof, pinSalt, ...blob } = await encryptShare(
        "secret",
        "4821"
      );
      await expect(pinProofFor(key, "4821", pinSalt ?? "")).resolves.toBe(
        pinProof
      );
      await expect(
        decryptShare(blob, key, { pin: "4821", pinSalt: pinSalt ?? "" })
      ).resolves.toBe("secret");
      await expect(decryptShare(blob, key)).rejects.toThrow(/./u);
      await expect(
        decryptShare(blob, key, { pin: "4822", pinSalt: pinSalt ?? "" })
      ).rejects.toThrow(/./u);
      await expect(pinProofFor(key, "4822", pinSalt ?? "")).resolves.not.toBe(
        pinProof
      );
    });
  });
});

describe(pinProblem, () => {
  it("accepts exactly six digits, the boxes the recipient types into", () => {
    expect(pinProblem(null)).toBeNull();
    expect(pinProblem(generatePin())).toBeNull();
    expect(pinProblem("12345")).not.toBeNull();
    expect(pinProblem("1234567")).not.toBeNull();
    expect(pinProblem("12345a")).not.toBeNull();
  });
});
