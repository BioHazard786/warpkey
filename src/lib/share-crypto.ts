/**
 * Browser-side encryption for share links. The key is generated here and only
 * ever placed in the URL fragment, which browsers never send to the server.
 */
/** Base64 chars; comfortably holds one credential's text secrets, not attachments. */
export const MAX_SHARE_CIPHERTEXT = 100_000;
/** A whole project handed over at once. D1 rows top out at 2MB. */
export const MAX_BUNDLE_CIPHERTEXT = 1_500_000;
/** Typed into six boxes (OtpField), so always six digits. */
export const PIN_LENGTH = 6;
const PIN_ITERATIONS = 600_000;
const SALT_BYTES = 16;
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

/** Present only when the link has a PIN. The server keeps the salt and a hash of the proof. */
export interface SharePin {
  pinProof: string;
  pinSalt: string;
}

const hkdf = async (ikm: Uint8Array<ArrayBuffer>, info: string) =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        hash: "SHA-256",
        info: new TextEncoder().encode(info),
        name: "HKDF",
        salt: new Uint8Array(0),
      },
      await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]),
      KEY_BYTES * 8
    )
  );

/** Slow on purpose: the PIN is short, so each guess must cost something. */
const stretchPin = async (pin: string, salt: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        hash: "SHA-256",
        iterations: PIN_ITERATIONS,
        name: "PBKDF2",
        salt,
      },
      await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(pin),
        "PBKDF2",
        false,
        ["deriveBits"]
      ),
      KEY_BYTES * 8
    )
  );

/**
 * With a PIN, the AES key needs both the link's key and the PIN, so a leaked
 * link alone opens nothing. The proof lets the server count wrong guesses
 * without learning the PIN or the key.
 */
const pinKeys = async (
  linkKey: Uint8Array<ArrayBuffer>,
  pin: string,
  salt: Uint8Array<ArrayBuffer>
) => {
  const stretched = await stretchPin(pin, salt);
  const both = new Uint8Array(linkKey.length + stretched.length);
  both.set(linkKey);
  both.set(stretched, linkKey.length);
  const [key, proof] = await Promise.all([
    hkdf(both, "warpkey-share-key"),
    hkdf(stretched, "warpkey-share-pin"),
  ]);
  return { key, proof: toBase64Url(proof) };
};

/** What the server needs to check a PIN guess; computed before asking it for the ciphertext. */
export const pinProofFor = async (
  key: string,
  pin: string,
  pinSalt: string
): Promise<string> => {
  const { proof } = await pinKeys(fromBase64Url(key), pin, fromBase64(pinSalt));
  return proof;
};

export const encryptShare = async (
  plaintext: string,
  pin?: string
): Promise<ShareBlob & Partial<SharePin> & { key: string }> => {
  const raw = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const locked = pin ? await pinKeys(raw, pin, salt) : null;
  const encrypted = await crypto.subtle.encrypt(
    { iv, name: "AES-GCM" },
    await importKey(locked?.key ?? raw, "encrypt"),
    new TextEncoder().encode(plaintext)
  );
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
    key: toBase64Url(raw),
    ...(locked ? { pinProof: locked.proof, pinSalt: toBase64(salt) } : {}),
  };
};

export const decryptShare = async (
  { ciphertext, iv }: ShareBlob,
  key: string,
  pin?: { pin: string; pinSalt: string }
): Promise<string> => {
  const raw = fromBase64Url(key);
  if (raw.length !== KEY_BYTES) {
    throw new Error("This link is missing its key. Ask for a new one.");
  }
  const locked = pin
    ? await pinKeys(raw, pin.pin, fromBase64(pin.pinSalt))
    : null;
  const aesKey = locked?.key ?? raw;
  const decrypted = await crypto.subtle.decrypt(
    { iv: fromBase64(iv), name: "AES-GCM" },
    await importKey(aesKey, "decrypt"),
    fromBase64(ciphertext)
  );
  return new TextDecoder().decode(decrypted);
};

/** Six random digits: easy to read out over the phone. */
export const generatePin = (): string =>
  String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(
    PIN_LENGTH,
    "0"
  );

const PIN_PATTERN = /^\d{6}$/u;

export const pinProblem = (pin: string | null): string | null =>
  pin !== null && !PIN_PATTERN.test(pin)
    ? `The PIN needs ${PIN_LENGTH} digits.`
    : null;
