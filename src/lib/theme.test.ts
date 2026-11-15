import { describe, expect, it } from "vitest";

import { parseTheme } from "./theme";

describe(parseTheme, () => {
  it("accepts the two supported themes", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
  });

  it("falls back to light for anything else", () => {
    expect(parseTheme(undefined)).toBe("light");
    expect(parseTheme("system")).toBe("light");
    expect(parseTheme(42)).toBe("light");
  });
});
