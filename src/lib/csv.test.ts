import { describe, expect, it } from "vitest";

import { parseCsv } from "./csv";

describe(parseCsv, () => {
  it("splits rows and cells", () => {
    expect(parseCsv("a,b\n1,2\n")).toStrictEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps commas, quotes and newlines inside quoted cells", () => {
    expect(parseCsv('a,"b,c","say ""hi""","line1\nline2",')).toStrictEqual([
      ["a", "b,c", 'say "hi"', "line1\nline2", ""],
    ]);
  });

  it("handles CRLF, a byte order mark and blank lines", () => {
    expect(parseCsv("\uFEFFa,b\r\n\r\n1,\r\n")).toStrictEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });

  it("refuses a quoted cell that never closes", () => {
    expect(() => parseCsv('a,"b\n1,2')).toThrow("never closed");
  });
});
