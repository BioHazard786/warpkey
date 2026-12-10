export type DeviceKind = "desktop" | "mobile" | "tablet";

export interface Device {
  kind: DeviceKind;
  label: string;
}

const BRAVE_HINT = /"Brave"/u;
const BRAVE_TAG = " Brave";

// Brave's User-Agent is byte-for-byte Chrome's; only the Sec-CH-UA header names it.
// Called when a session is created, so the stored agent can say Brave.
export const tagBrave = (
  userAgent: string | null,
  secChUa: string | null
): string | null =>
  userAgent && secChUa && BRAVE_HINT.test(secChUa)
    ? `${userAgent}${BRAVE_TAG}`
    : userAgent;

const EXTENSION_TAG = " Warpkey-Extension";

// The extension's service worker sends its browser's agent unchanged, so the
// device sign-in tags it. Must run before tagBrave, whose tag has to stay last.
export const tagExtension = (userAgent: string | null): string | null =>
  userAgent && `${userAgent}${EXTENSION_TAG}`;

// Order matters: Edge, Opera and Brave also say "Chrome"; Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/^Warpkey\//u, "Warpkey app"],
  [/Brave$/u, "Brave"],
  [/Edg(?:e|A|iOS)?\//u, "Edge"],
  [/OPR\/|Opera/u, "Opera"],
  [/Firefox\/|FxiOS\//u, "Firefox"],
  [/Chrome\/|CriOS\//u, "Chrome"],
  [/Safari\//u, "Safari"],
];

// iPhone/iPad/Android first: their agents also mention Mac OS X or Linux.
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/u, "iOS"],
  [/iPad/u, "iPadOS"],
  [/Android/u, "Android"],
  [/Windows/u, "Windows"],
  [/Mac OS X|Macintosh/u, "macOS"],
  [/CrOS/u, "ChromeOS"],
  [/Linux|X11/u, "Linux"],
];

const IPAD = /iPad/u;
const ANDROID_PHONE = /Android.*Mobile/u;
const ANDROID = /Android/u;
const MOBILE = /iPhone|Mobile/u;

const kindOf = (ua: string): DeviceKind => {
  if (IPAD.test(ua)) {
    return "tablet";
  }
  if (ANDROID.test(ua) && !ANDROID_PHONE.test(ua)) {
    return "tablet";
  }
  return MOBILE.test(ua) ? "mobile" : "desktop";
};

const firstMatch = (table: [RegExp, string][], ua: string) =>
  table.find(([pattern]) => pattern.test(ua))?.[1];

/** A short human label ("Chrome on Windows") and a device kind for the icon. */
export const describeDevice = (
  userAgent: string | null | undefined
): Device => {
  const browser = firstMatch(BROWSERS, userAgent ?? "");
  const system = firstMatch(SYSTEMS, userAgent ?? "");
  if (!(browser && system)) {
    return { kind: "desktop", label: "Unknown device" };
  }
  const app = userAgent?.includes(EXTENSION_TAG)
    ? `${browser} extension`
    : browser;
  return { kind: kindOf(userAgent ?? ""), label: `${app} on ${system}` };
};
