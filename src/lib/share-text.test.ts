import { describe, expect, it } from "vitest";

import { formatShareText } from "./share-text";

describe(formatShareText, () => {
  it("lists only the fields that are present, labelled", () => {
    expect(
      formatShareText(
        { title: "Hosting", url: "https://h.test", username: "me" },
        { notes: "n", password: "pw" }
      )
    ).toBe(
      "Hosting\nURL: https://h.test\nUsername: me\nPassword: pw\nNotes: n"
    );
  });

  it("puts multi-line values on their own lines", () => {
    expect(
      formatShareText({ title: "k" }, { privateKey: "line1\nline2" })
    ).toBe("k\nPrivate key:\nline1\nline2");
  });
});
