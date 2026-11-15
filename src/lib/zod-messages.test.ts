import { describe, expect, it } from "vitest";
import { z } from "zod";

import "./zod-messages";

const messageOf = (schema: z.ZodType, input: unknown) => {
  const result = schema.safeParse(input);
  return result.success ? null : result.error.issues[0]?.message;
};

describe("zod messages", () => {
  it("explains a too-short string", () => {
    expect(messageOf(z.string().min(10), "abc")).toBe(
      "Must be at least 10 characters."
    );
  });

  it("treats an empty required string as missing", () => {
    expect(messageOf(z.string().min(1), "")).toBe("This field is required.");
  });

  it("explains a too-long string", () => {
    expect(messageOf(z.string().max(80), "x".repeat(81))).toBe(
      "Must be at most 80 characters."
    );
  });

  it("explains a bad email", () => {
    expect(messageOf(z.email(), "nope")).toBe("Enter a valid email address.");
  });

  it("explains a missing value", () => {
    expect(messageOf(z.string(), undefined)).toBe("This field is required.");
  });
});
