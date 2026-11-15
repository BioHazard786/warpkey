import { describe, expect, it } from "vitest";

import { base32Decode, parseTotpSecret, totp } from "./totp";

// RFC 6238 appendix B, SHA-1, secret "12345678901234567890".
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe(totp, () => {
  it.each([
    [59, "94287082"],
    [1_111_111_109, "07081804"],
    [1_111_111_111, "14050471"],
    [1_234_567_890, "89005924"],
    [2_000_000_000, "69279037"],
    [20_000_000_000, "65353130"],
  ])("matches the RFC 6238 vector at t=%i", async (time, expected) => {
    await expect(
      totp(RFC_SECRET, { digits: 8, timestamp: time * 1000 })
    ).resolves.toBe(expected);
  });

  it("defaults to 6 digits on a 30s period", async () => {
    await expect(totp(RFC_SECRET, { timestamp: 59_000 })).resolves.toBe(
      "287082"
    );
  });

  it("changes only at period boundaries", async () => {
    const a = await totp(RFC_SECRET, { timestamp: 30_000 });
    const b = await totp(RFC_SECRET, { timestamp: 59_999 });
    const c = await totp(RFC_SECRET, { timestamp: 60_000 });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe(base32Decode, () => {
  it("decodes RFC 4648 text, ignoring case, spaces and padding", () => {
    const bytes = base32Decode("mzxw 6ytb oi======");
    expect(new TextDecoder().decode(bytes)).toBe("foobar");
  });

  it("rejects invalid characters", () => {
    expect(() => base32Decode("abc1")).toThrow(/base32/u);
  });
});

describe(parseTotpSecret, () => {
  it("accepts a bare secret or an otpauth:// URI", () => {
    expect(parseTotpSecret("jbsw y3dp")).toStrictEqual({ secret: "JBSWY3DP" });
    expect(
      parseTotpSecret(
        "otpauth://totp/Acme:bob?secret=JBSWY3DP&digits=8&period=60&issuer=Acme"
      )
    ).toStrictEqual({ digits: 8, period: 60, secret: "JBSWY3DP" });
  });
});
