import { describe, expect, it } from "vitest";

import { errorMessage } from "./errors";

describe(errorMessage, () => {
  it("returns a plain error message", () => {
    expect(errorMessage(new Error("Nope"))).toBe("Nope");
  });

  it("unwraps serialized validation issues", () => {
    const issues = JSON.stringify([
      { message: "Must be at least 10 characters.", path: ["password"] },
      { message: "Enter a valid email address.", path: ["email"] },
    ]);
    expect(errorMessage(new Error(issues))).toBe(
      "Must be at least 10 characters. Enter a valid email address."
    );
  });

  it("falls back for anything else", () => {
    expect(errorMessage("boom")).toBe(
      "Something went wrong. Please try again."
    );
  });
});
