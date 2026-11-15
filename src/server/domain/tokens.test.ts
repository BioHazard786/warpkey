import { describe, expect, it } from "vitest";

import { generateToken, hashToken } from "./tokens";

describe("tokens", () => {
  it("generates unique url-safe tokens with at least 256 bits of entropy", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43,}$/u);
  });

  it("hashes deterministically to a 64-char hex SHA-256", async () => {
    const h1 = await hashToken("hello");
    expect(h1).toBe(await hashToken("hello"));
    expect(h1).toMatch(/^[0-9a-f]{64}$/u);
    expect(h1).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    );
    await expect(hashToken("hello!")).resolves.not.toBe(h1);
  });
});
