/** The "Approve from web" code, carried through sign-in so the link survives it. */
const USER_CODE = /^[A-Z]{8}$/u;

/** Accepts a code as typed or linked; null for anything else, so it can't steer a redirect. */
export const userCodeFrom = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const code = value.replaceAll(/[\s-]/gu, "").toUpperCase();
  return USER_CODE.test(code) ? code : undefined;
};

export const afterSignIn = (device?: string): string =>
  device ? `/device?user_code=${device}` : "/";

// Consonants only: no accidental words, and the router can't read a code as a number.
const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";

export const generateUserCode = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) =>
    ALPHABET.charAt(n % ALPHABET.length)
  ).join("");
