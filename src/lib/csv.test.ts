import { describe, expect, it } from "vitest";

import { parseCsv, toCsv } from "./csv";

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

describe(toCsv, () => {
  it("quotes only what needs it, and parseCsv reads it back exactly", () => {
    const rows = [
      ["name", "notes"],
      ['say "hi"', "line one\nline two"],
      ["a,b", "plain"],
    ];
    const text = toCsv(rows);
    expect(text.split("\r\n")[0]).toBe("name,notes");
    expect(parseCsv(text)).toStrictEqual(rows);
  });
});
