export type Browser = "chrome" | "firefox";

const ICONS = {
  16: "icons/icon-16.png",
  32: "icons/icon-32.png",
  48: "icons/icon-48.png",
  128: "icons/icon-128.png",
};

/**
 * One source, two manifests. Chromium runs the background as a service worker
 * and clears the clipboard through an offscreen page; Firefox runs it as an
 * event page, which has a document of its own.
 */
export const manifest = (browser: Browser, version: string) => ({
  action: { default_icon: ICONS, default_popup: "popup.html" },
  background:
    browser === "chrome"
      ? { service_worker: "background.js", type: "module" }
      : { scripts: ["background.js"], type: "module" },
  ...(browser === "firefox" && {
    browser_specific_settings: {
      gecko: {
        data_collection_permissions: { required: ["none"] },
        id: "extension@warpkey.app",
        strict_min_version: "128.0",
      },
    },
  }),
  commands: {
    _execute_action: {
      description: "Open Warpkey",
      suggested_key: { default: "Alt+Shift+W" },
    },
  },
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'none'",
  },
  description:
    "Fill and save logins from your self-hosted Warpkey vault. Every password you use is logged in your team's audit trail.",
  icons: ICONS,
  manifest_version: 3,
  name: "Warpkey",
  // The vault's address is only known once someone types it, so access is asked for then.
  optional_host_permissions: ["https://*/*", "http://*/*"],
  permissions: [
    "activeTab",
    "alarms",
    "clipboardWrite",
    "scripting",
    "storage",
    ...(browser === "chrome" ? ["offscreen"] : []),
  ],
  version,
});
