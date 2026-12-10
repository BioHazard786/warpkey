import { describe, expect, it } from "vitest";

import { afterSignIn, generateUserCode, userCodeFrom } from "./device-link";

describe("device links", () => {
  it("takes a code however it was typed", () => {
    expect(userCodeFrom(" bcdf-ghjk ")).toBe("BCDFGHJK");
    expect(userCodeFrom("BCDFGHJK")).toBe("BCDFGHJK");
  });

  it("refuses anything that isn't a code, so it can't redirect elsewhere", () => {
    for (const bad of ["//evil.test", "BCDF/../x", "ABC", "", 12_345_678]) {
      expect(userCodeFrom(bad)).toBeUndefined();
    }
  });

  it("returns to the approval page after sign-in", () => {
    expect(afterSignIn("BCDFGHJK")).toBe("/device?user_code=BCDFGHJK");
    expect(afterSignIn()).toBe("/");
  });

  it("makes codes of its own shape", () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateUserCode();
      expect(userCodeFrom(code)).toBe(code);
    }
  });
});
