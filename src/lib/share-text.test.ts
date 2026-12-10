import { describe, expect, it } from "vitest";

import { parseCsv, toCsv } from "./csv";
import { mapImport } from "./import-map";
import { bundleRows, formatShareText, isShareBundle } from "./share-text";
import type { ShareBundle } from "./share-text";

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

describe(bundleRows, () => {
  it("writes a handover that Warpkey's own import reads back", () => {
    const bundle: ShareBundle = {
      items: [
        {
          secret: { apiKey: "k-123", notes: "n", password: "pw" },
          title: "Hosting",
          url: "https://h.test",
          username: "me",
        },
      ],
      project: "Acme",
      version: 1,
    };
    const { inputs } = mapImport(parseCsv(toCsv(bundleRows(bundle))));
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toMatchObject({
      secret: { notes: "API key: k-123\nNotes: n", password: "pw" },
      title: "Hosting",
      url: "https://h.test",
      username: "me",
    });
  });

  it("recognises a bundle and nothing else", () => {
    expect(isShareBundle({ items: [], project: "x", version: 1 })).toBeTruthy();
    expect(isShareBundle("Hosting\nPassword: pw")).toBeFalsy();
  });
});
