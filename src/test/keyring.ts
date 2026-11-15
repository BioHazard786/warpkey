import { parseKeyRing } from "@/server/crypto";

export const makeKeyRing = () =>
  parseKeyRing(
    `1:${btoa(String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(32))))}`
  );
