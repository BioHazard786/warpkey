/* eslint-disable no-bitwise -- base32 decoding and RFC 4226 dynamic truncation are bit manipulation by definition */
/** RFC 6238 TOTP (HMAC-SHA1) using WebCrypto. */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const base32Decode = (input: string): Uint8Array<ArrayBuffer> => {
  const clean = input.replaceAll(/[\s=]/gu, "").toUpperCase();
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error("Invalid base32 secret.");
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
};

interface TotpOptions {
  digits?: number;
  period?: number;
  timestamp?: number;
}

export const totp = async (
  secret: string,
  { digits = 6, period = 30, timestamp = Date.now() }: TotpOptions = {}
): Promise<string> => {
  const counter = Math.floor(timestamp / 1000 / period);
  const message = new ArrayBuffer(8);
  const view = new DataView(message);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);

  const key = await crypto.subtle.importKey(
    "raw",
    base32Decode(secret),
    { hash: "SHA-1", name: "HMAC" },
    false,
    ["sign"]
  );
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = (hmac.at(-1) ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    ((hmac[offset + 1] ?? 0) << 16) |
    ((hmac[offset + 2] ?? 0) << 8) |
    (hmac[offset + 3] ?? 0);
  return String(binary % 10 ** digits).padStart(digits, "0");
};

/** Accepts a bare base32 secret or an `otpauth://` URI and normalizes it. */
export const parseTotpSecret = (input: string) => {
  const trimmed = input.trim();
  if (trimmed.toLowerCase().startsWith("otpauth://")) {
    const params = new URL(trimmed).searchParams;
    const secret = (params.get("secret") ?? "")
      .replaceAll(/\s/gu, "")
      .toUpperCase();
    const result: { digits?: number; period?: number; secret: string } = {
      secret,
    };
    if (params.get("digits")) {
      result.digits = Number(params.get("digits"));
    }
    if (params.get("period")) {
      result.period = Number(params.get("period"));
    }
    return result;
  }
  return { secret: trimmed.replaceAll(/\s/gu, "").toUpperCase() };
};
