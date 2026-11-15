import { describe, expect, it } from "vitest";

import { paletteFilter } from "./palette-filter";

describe(paletteFilter, () => {
  const keywords = ["Hosting", "Acme Corp", "admin@acme.com", "cpanel"];

  it("matches every word, in any order, case-insensitively", () => {
    expect(paletteFilter("id", "acme HOSTING", keywords)).toBe(1);
    expect(paletteFilter("id", "cpanel acme", keywords)).toBe(1);
  });

  it("matches substrings of any field", () => {
    expect(paletteFilter("id", "admin@", keywords)).toBe(1);
  });

  it("rejects when any word is missing", () => {
    expect(paletteFilter("id", "acme dns", keywords)).toBe(0);
  });

  it("shows everything for an empty query", () => {
    expect(paletteFilter("id", "   ", keywords)).toBe(1);
  });

  it("never matches on the item value itself", () => {
    expect(paletteFilter("3f9a-uuid", "uuid", keywords)).toBe(0);
  });
});
