import { describe, expect, it } from "vitest";

import { describeDevice, tagBrave, tagExtension } from "./user-agent";

const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const FIREFOX_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0";
const EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";
const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

describe(describeDevice, () => {
  it.each([
    [CHROME_WIN, "Chrome on Windows", "desktop"],
    [IPHONE, "Safari on iOS", "mobile"],
    [IPAD, "Safari on iPadOS", "tablet"],
    [ANDROID_TABLET, "Chrome on Android", "tablet"],
    [ANDROID_PHONE, "Chrome on Android", "mobile"],
    [FIREFOX_LINUX, "Firefox on Linux", "desktop"],
    [EDGE, "Edge on Windows", "desktop"],
    [SAFARI_MAC, "Safari on macOS", "desktop"],
    [
      "Warpkey/1.0 (Android 16; SM-G990E) Mobile",
      "Warpkey app on Android",
      "mobile",
    ],
    ["Warpkey/1.0 (Android 16; SM-X710)", "Warpkey app on Android", "tablet"],
  ] as const)("reads %s", (ua, label, kind) => {
    expect(describeDevice(ua)).toStrictEqual({ kind, label });
  });

  it("recognises Brave from the tag added at sign-in", () => {
    expect(describeDevice(`${CHROME_WIN} Brave`).label).toBe(
      "Brave on Windows"
    );
  });

  it("names the browser extension from the tag added at device sign-in", () => {
    expect(describeDevice(tagExtension(FIREFOX_LINUX)).label).toBe(
      "Firefox extension on Linux"
    );
    expect(
      describeDevice(tagBrave(tagExtension(CHROME_WIN), '"Brave";v="130"'))
        .label
    ).toBe("Brave extension on Windows");
  });

  it("falls back for missing or unknown agents", () => {
    expect(describeDevice(null)).toStrictEqual({
      kind: "desktop",
      label: "Unknown device",
    });
    expect(describeDevice("curl/8.0").label).toBe("Unknown device");
  });
});

describe(tagBrave, () => {
  it("adds the tag only when the client hints name Brave", () => {
    const hints = '"Brave";v="130", "Chromium";v="130", "Not?A_Brand";v="99"';
    expect(tagBrave(CHROME_WIN, hints)).toBe(`${CHROME_WIN} Brave`);
    expect(tagBrave(CHROME_WIN, '"Chromium";v="130"')).toBe(CHROME_WIN);
    expect(tagBrave(CHROME_WIN, null)).toBe(CHROME_WIN);
    expect(tagBrave(null, hints)).toBeNull();
  });
});
