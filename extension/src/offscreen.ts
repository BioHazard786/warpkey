/// <reference types="chrome" />
import { wipeClipboard } from "./wipe-clipboard";

chrome.runtime.onMessage.addListener((message: { type: string }) => {
  if (message.type === "wipe-clipboard") {
    wipeClipboard();
  }
});
