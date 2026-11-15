/**
 * Envelope encryption with WebCrypto only.
 *
 * Every secret gets its own random 256-bit data key (DEK). The payload is
 * AES-256-GCM encrypted with the DEK, and the DEK is itself AES-GCM wrapped by
 * a key-encryption key (KEK) from the ENCRYPTION_KEYS secret. The credential id
 * is bound in as AAD both times so ciphertexts can't be swapped between rows.
 * Rotating a KEK only rewraps DEKs; payload ciphertext is untouched.
 */

export interface EncryptedBlob {
  ciphertext: string;
  dekIv: string;
  iv: string;
  kekVersion: number;
  wrappedDek: string;
}

export interface KeyRing {
  active: number;
  keys: Map<number, CryptoKey>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const KEY_BYTES = 32;
const IV_BYTES = 12;

const toBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCodePoint(...bytes));

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(value), (c) => c.codePointAt(0) ?? 0);

const keyError = (detail: string) =>
  new Error(`Invalid ENCRYPTION_KEYS: ${detail}`);

const importAesKey = (raw: Uint8Array<ArrayBuffer>, usages: KeyUsage[]) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, usages);

/** Parses `"1:<base64>,2:<base64>"`. The highest version is the active key. */
export const parseKeyRing = async (raw: string): Promise<KeyRing> => {
  const entries = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) {
    throw keyError("no keys configured");
  }
  const keys = new Map<number, CryptoKey>();
  for (const entry of entries) {
    const [versionText, material, ...extra] = entry.split(":");
    const version = Number(versionText);
    if (
      !(Number.isInteger(version) && version > 0) ||
      !material ||
      extra.length > 0
    ) {
      throw keyError(`expected "<version>:<base64 key>", got "${versionText}"`);
    }
    if (keys.has(version)) {
      throw keyError(`duplicate version ${version}`);
    }
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = fromBase64(material);
    } catch {
      throw keyError(`version ${version} is not valid base64`);
    }
    if (bytes.length !== KEY_BYTES) {
      throw keyError(`version ${version} must decode to ${KEY_BYTES} bytes`);
    }
    // oxlint-disable-next-line no-await-in-loop -- a handful of keys at most
    keys.set(version, await importAesKey(bytes, ["encrypt", "decrypt"]));
  }
  return { active: Math.max(...keys.keys()), keys };
};

const getKek = (ring: KeyRing, version: number): CryptoKey => {
  const key = ring.keys.get(version);
  if (!key) {
    throw new Error(`Encryption key version ${version} is not configured.`);
  }
  return key;
};

const randomIv = () => crypto.getRandomValues(new Uint8Array(IV_BYTES));

export const encryptSecret = async (
  ring: KeyRing,
  plaintext: string,
  aad: string
): Promise<EncryptedBlob> => {
  const dekBytes = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const dek = await importAesKey(dekBytes, ["encrypt"]);
  const additionalData = encoder.encode(aad);

  const iv = randomIv();
  const ciphertext = await crypto.subtle.encrypt(
    { additionalData, iv, name: "AES-GCM" },
    dek,
    encoder.encode(plaintext)
  );

  const dekIv = randomIv();
  const wrappedDek = await crypto.subtle.encrypt(
    { additionalData, iv: dekIv, name: "AES-GCM" },
    getKek(ring, ring.active),
    dekBytes
  );

  return {
    ciphertext: toBase64(new Uint8Array(ciphertext)),
    dekIv: toBase64(dekIv),
    iv: toBase64(iv),
    kekVersion: ring.active,
    wrappedDek: toBase64(new Uint8Array(wrappedDek)),
  };
};

const unwrapDek = (ring: KeyRing, blob: EncryptedBlob, aad: string) =>
  crypto.subtle.decrypt(
    {
      additionalData: encoder.encode(aad),
      iv: fromBase64(blob.dekIv),
      name: "AES-GCM",
    },
    getKek(ring, blob.kekVersion),
    fromBase64(blob.wrappedDek)
  );

export const decryptSecret = async (
  ring: KeyRing,
  blob: EncryptedBlob,
  aad: string
): Promise<string> => {
  const dek = await importAesKey(
    new Uint8Array(await unwrapDek(ring, blob, aad)),
    ["decrypt"]
  );
  const plaintext = await crypto.subtle.decrypt(
    {
      additionalData: encoder.encode(aad),
      iv: fromBase64(blob.iv),
      name: "AES-GCM",
    },
    dek,
    fromBase64(blob.ciphertext)
  );
  return decoder.decode(plaintext);
};

/** Re-wraps the DEK under the active KEK. The payload ciphertext is unchanged. */
export const rewrapDek = async (
  ring: KeyRing,
  blob: EncryptedBlob,
  aad: string
): Promise<EncryptedBlob> => {
  const dekBytes = await unwrapDek(ring, blob, aad);
  const dekIv = randomIv();
  const wrappedDek = await crypto.subtle.encrypt(
    { additionalData: encoder.encode(aad), iv: dekIv, name: "AES-GCM" },
    getKek(ring, ring.active),
    dekBytes
  );
  return {
    ...blob,
    dekIv: toBase64(dekIv),
    kekVersion: ring.active,
    wrappedDek: toBase64(new Uint8Array(wrappedDek)),
  };
};
