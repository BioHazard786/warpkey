/**
 * Browser-side encryption for share links. The key is generated here and only
 * ever placed in the URL fragment, which browsers never send to the server.
 */
/** Base64 chars; comfortably holds one credential's text secrets, not attachments. */
export const MAX_SHARE_CIPHERTEXT = 100_000;
const IV_BYTES = 12;
const KEY_BYTES = 32;

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
};

const fromBase64 = (data: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(data), (c) => c.codePointAt(0) ?? 0);

const toBase64Url = (bytes: Uint8Array): string =>
  toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

const fromBase64Url = (data: string): Uint8Array<ArrayBuffer> =>
  fromBase64(data.replaceAll("-", "+").replaceAll("_", "/"));

const importKey = (raw: Uint8Array<ArrayBuffer>, usage: KeyUsage) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, [usage]);

export interface ShareBlob {
  ciphertext: string;
  iv: string;
}

export const encryptShare = async (
  plaintext: string
): Promise<ShareBlob & { key: string }> => {
  const raw = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { iv, name: "AES-GCM" },
    await importKey(raw, "encrypt"),
    new TextEncoder().encode(plaintext)
  );
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
    key: toBase64Url(raw),
  };
};

export const decryptShare = async (
  { ciphertext, iv }: ShareBlob,
  key: string
): Promise<string> => {
  const raw = fromBase64Url(key);
  if (raw.length !== KEY_BYTES) {
    throw new Error("This link is missing its key. Ask for a new one.");
  }
  const decrypted = await crypto.subtle.decrypt(
    { iv: fromBase64(iv), name: "AES-GCM" },
    await importKey(raw, "decrypt"),
    fromBase64(ciphertext)
  );
  return new TextDecoder().decode(decrypted);
};
