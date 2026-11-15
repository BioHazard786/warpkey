const CLEAR_AFTER_MS = 30_000;

/** Returns false if the clipboard is unavailable (e.g. the tab was closed). */
const clearClipboard = async (): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText("");
    return true;
  } catch {
    return false;
  }
};

/** Copies text and wipes the clipboard 30s later so secrets don't linger. */
export const copyWithAutoClear = async (text: string): Promise<void> => {
  await navigator.clipboard.writeText(text);
  setTimeout(clearClipboard, CLEAR_AFTER_MS);
};
