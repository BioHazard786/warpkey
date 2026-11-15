import { describe, expect, it } from "vitest";

import {
  decryptSecret,
  encryptSecret,
  parseKeyRing,
  rewrapDek,
} from "./crypto";

const b64Key = () =>
  btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(32))));

const flipFirstByte = (b64: string) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.codePointAt(0) ?? 0);
  bytes[0] = ((bytes[0] ?? 0) + 1) % 256;
  return btoa(String.fromCodePoint(...bytes));
};

describe(parseKeyRing, () => {
  it("picks the highest version as active", async () => {
    const ring = await parseKeyRing(
      `1:${b64Key()},3:${b64Key()},2:${b64Key()}`
    );
    expect(ring.active).toBe(3);
    expect([...ring.keys.keys()].toSorted()).toStrictEqual([1, 2, 3]);
  });

  it.each([
    ["empty", ""],
    ["no version", b64Key()],
    ["non-numeric version", `x:${b64Key()}`],
    ["short key", `1:${btoa("too short")}`],
    ["bad base64", "1:!!!notbase64!!!"],
    ["duplicate version", `1:${b64Key()},1:${b64Key()}`],
  ])("rejects %s", async (_name, raw) => {
    await expect(parseKeyRing(raw)).rejects.toThrow(/ENCRYPTION_KEYS/u);
  });
});

describe("envelope encryption", () => {
  it("round-trips unicode text", async () => {
    const ring = await parseKeyRing(`1:${b64Key()}`);
    const secret = JSON.stringify({ note: "pässwörd 🔑", password: "hunter2" });
    const blob = await encryptSecret(ring, secret, "cred-1");
    await expect(decryptSecret(ring, blob, "cred-1")).resolves.toBe(secret);
  });

  it("never stores plaintext and varies per call", async () => {
    const ring = await parseKeyRing(`1:${b64Key()}`);
    const a = await encryptSecret(ring, "hunter2", "cred-1");
    const b = await encryptSecret(ring, "hunter2", "cred-1");
    expect(JSON.stringify(a)).not.toContain("hunter2");
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.wrappedDek).not.toBe(b.wrappedDek);
    expect(a.kekVersion).toBe(1);
  });

  it("fails when bound to a different credential id (AAD)", async () => {
    const ring = await parseKeyRing(`1:${b64Key()}`);
    const blob = await encryptSecret(ring, "hunter2", "cred-1");
    await expect(decryptSecret(ring, blob, "cred-2")).rejects.toThrow(
      /operation/iu
    );
  });

  it("detects tampering with the ciphertext or the wrapped key", async () => {
    const ring = await parseKeyRing(`1:${b64Key()}`);
    const blob = await encryptSecret(ring, "hunter2", "cred-1");
    await expect(
      decryptSecret(
        ring,
        { ...blob, ciphertext: flipFirstByte(blob.ciphertext) },
        "cred-1"
      )
    ).rejects.toThrow(/operation/iu);
    await expect(
      decryptSecret(
        ring,
        { ...blob, wrappedDek: flipFirstByte(blob.wrappedDek) },
        "cred-1"
      )
    ).rejects.toThrow(/operation/iu);
  });

  it("fails clearly when the KEK version is missing", async () => {
    const ring = await parseKeyRing(`1:${b64Key()}`);
    const other = await parseKeyRing(`2:${b64Key()}`);
    const blob = await encryptSecret(ring, "x", "c");
    await expect(decryptSecret(other, blob, "c")).rejects.toThrow(
      /key version 1/u
    );
  });
});

describe("KEK rotation", () => {
  it("rewraps the DEK under the new key without touching the ciphertext", async () => {
    const k1 = b64Key();
    const k2 = b64Key();
    const oldRing = await parseKeyRing(`1:${k1}`);
    const blob = await encryptSecret(oldRing, "hunter2", "cred-1");

    const rotatedRing = await parseKeyRing(`1:${k1},2:${k2}`);
    const rewrapped = await rewrapDek(rotatedRing, blob, "cred-1");
    expect(rewrapped.kekVersion).toBe(2);
    expect(rewrapped.ciphertext).toBe(blob.ciphertext);
    expect(rewrapped.iv).toBe(blob.iv);
    expect(rewrapped.wrappedDek).not.toBe(blob.wrappedDek);

    // The old key can now be retired.
    const retired = await parseKeyRing(`2:${k2}`);
    await expect(decryptSecret(retired, rewrapped, "cred-1")).resolves.toBe(
      "hunter2"
    );
  });
});
