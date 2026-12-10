import { ANDROID_CLIENT_ID } from "./android-app";

export const EXTENSION_CLIENT_ID = "warpkey-extension";

/** Apps that may sign in through "Approve from web", as the approval page names them. */
export const DEVICE_CLIENTS: Record<string, string> = {
  [ANDROID_CLIENT_ID]: "Warpkey for Android",
  [EXTENSION_CLIENT_ID]: "The Warpkey browser extension",
};
