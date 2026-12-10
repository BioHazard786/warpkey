/**
 * Ed25519 deploy keys made in the browser, written in OpenSSH's own formats so
 * they work with `ssh -i` and paste straight into authorized_keys.
 */
const KEY_TYPE = "ssh-ed25519";
const encoder = new TextEncoder();

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
};

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const uint32 = (n: number) => {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n);
  return out;
};

/** SSH wire format: a length-prefixed byte string. */
const sshString = (value: Uint8Array | string) => {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  return concat([uint32(bytes.length), bytes]);
};

/** Whether this browser's Web Crypto can make Ed25519 keys (recent Chrome, Firefox, Safari). */
export const canGenerateSshKey = async (): Promise<boolean> => {
  try {
    await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
};

export interface SshKeyPair {
  /** `-----BEGIN OPENSSH PRIVATE KEY-----`, unencrypted: the vault encrypts it. */
  privateKey: string;
  /** One authorized_keys line. */
  publicKey: string;
}

export const generateSshKey = async (comment: string): Promise<SshKeyPair> => {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const [rawPublic, pkcs8] = await Promise.all([
    crypto.subtle.exportKey("raw", pair.publicKey),
    crypto.subtle.exportKey("pkcs8", pair.privateKey),
  ]);
  const pub = new Uint8Array(rawPublic);
  // PKCS#8 for Ed25519 ends with the 32-byte seed.
  const seed = new Uint8Array(pkcs8).slice(-32);
  const publicBlob = concat([sshString(KEY_TYPE), sshString(pub)]);

  const check = crypto.getRandomValues(new Uint8Array(4));
  const unpadded = concat([
    check,
    check,
    sshString(KEY_TYPE),
    sshString(pub),
    sshString(concat([seed, pub])),
    sshString(comment),
  ]);
  // Padded with 1, 2, 3… to a multiple of 8 (the "none" cipher's block size).
  const padding = Uint8Array.from(
    { length: (8 - (unpadded.length % 8)) % 8 },
    (_, i) => i + 1
  );
  const body = concat([
    encoder.encode("openssh-key-v1\0"),
    sshString("none"),
    sshString("none"),
    sshString(""),
    uint32(1),
    sshString(publicBlob),
    sshString(concat([unpadded, padding])),
  ]);
  const lines = toBase64(body).match(/.{1,70}/gu) ?? [];
  return {
    privateKey: [
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      ...lines,
      "-----END OPENSSH PRIVATE KEY-----",
      "",
    ].join("\n"),
    publicKey: `${KEY_TYPE} ${toBase64(publicBlob)} ${comment}`.trim(),
  };
};
