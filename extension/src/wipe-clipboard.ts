const blank = (e: ClipboardEvent) => {
  e.clipboardData?.setData("text/plain", "");
  e.preventDefault();
};

/** Empties the clipboard from a page that isn't focused, where navigator.clipboard is refused. */
export const wipeClipboard = () => {
  document.addEventListener("copy", blank);
  // oxlint-disable-next-line typescript/no-deprecated -- the only clipboard write an unfocused extension page gets
  document.execCommand("copy");
  document.removeEventListener("copy", blank);
};
