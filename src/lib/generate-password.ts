const LOWER = "abcdefghijkmnopqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_=+?";

interface Options {
  length?: number;
  symbols?: boolean;
}

/** Uniform integer in [0, max) via rejection sampling, so there is no modulo bias. */
const randomInt = (max: number): number => {
  const limit = 2 ** 32 - (2 ** 32 % max);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const [value] = buf;
    if (value !== undefined && value < limit) {
      return value % max;
    }
  }
};

const pick = (alphabet: string): string =>
  alphabet.charAt(randomInt(alphabet.length));

export const generatePassword = ({
  length = 20,
  symbols = true,
}: Options = {}): string => {
  const size = Math.min(128, Math.max(8, length));
  const classes = [LOWER, UPPER, DIGITS, ...(symbols ? [SYMBOLS] : [])];
  const all = classes.join("");
  // One guaranteed character per class, the rest uniform, then Fisher-Yates.
  const chars = [
    ...classes.map((c) => pick(c)),
    ...Array.from({ length: size - classes.length }, () => pick(all)),
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i] as string;
    chars[i] = chars[j] as string;
    chars[j] = tmp;
  }
  return chars.join("");
};
