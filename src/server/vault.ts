import { getRequestHeaders } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";

import { parseKeyRing } from "@/server/crypto";
import type { KeyRing } from "@/server/crypto";

let ringPromise: Promise<KeyRing> | undefined;

/** The parsed ENCRYPTION_KEYS, cached for the life of the isolate. */
export const getKeyRing = (): Promise<KeyRing> => {
  ringPromise ??= parseKeyRing(env.ENCRYPTION_KEYS ?? "");
  return ringPromise;
};

/** Who/where, recorded on every reveal. */
export const requestMeta = () => {
  const headers = getRequestHeaders();
  return {
    ip: headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for"),
    userAgent: headers.get("user-agent"),
  };
};
