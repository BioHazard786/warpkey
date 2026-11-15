import { describe, expect, it } from "vitest";

import { generatePassword } from "./generate-password";

const classAt = (ch: string) => {
  if (/[a-z]/u.test(ch)) {
    return "lower";
  }
  if (/[A-Z]/u.test(ch)) {
    return "upper";
  }
  return /\d/u.test(ch) ? "digit" : "symbol";
};

describe(generatePassword, () => {
  it("defaults to 20 characters", () => {
    expect(generatePassword()).toHaveLength(20);
  });

  it("honours length and includes every enabled character class", () => {
    for (let i = 0; i < 50; i += 1) {
      const pw = generatePassword({ length: 12 });
      expect(pw).toHaveLength(12);
      expect(pw).toMatch(/[a-z]/u);
      expect(pw).toMatch(/[A-Z]/u);
      expect(pw).toMatch(/\d/u);
      expect(pw).toMatch(/[^A-Za-z0-9]/u);
    }
  });

  it("can drop symbols", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generatePassword({ symbols: false })).toMatch(/^[A-Za-z0-9]+$/u);
    }
  });

  it("never repeats across calls", () => {
    const seen = new Set(Array.from({ length: 200 }, () => generatePassword()));
    expect(seen.size).toBe(200);
  });

  it("clamps absurd lengths", () => {
    expect(generatePassword({ length: 2 })).toHaveLength(8);
    expect(generatePassword({ length: 5000 })).toHaveLength(128);
  });

  it("does not leave the guaranteed characters in fixed positions", () => {
    const first = new Set<string>();
    const last = new Set<string>();
    for (let i = 0; i < 400; i += 1) {
      const pw = generatePassword({ length: 20 });
      first.add(classAt(pw.charAt(0)));
      last.add(classAt(pw.charAt(19)));
    }
    expect(first.size).toBe(4);
    expect(last.size).toBe(4);
  });
});
