import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { db } from "@/db";
import { MAX_SHARE_CIPHERTEXT } from "@/lib/share-crypto";
import {
  consumeShare,
  createShare,
  MAX_SHARE_TTL_MS,
  MAX_SHARE_VIEWS,
  MIN_SHARE_TTL_MS,
} from "@/server/domain/shares";
import { authMiddleware } from "@/server/middleware";
import { requestMeta } from "@/server/vault";

export const createShareFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      ciphertext: z.string().min(1).max(MAX_SHARE_CIPHERTEXT),
      credentialId: z.string().min(1).max(100),
      iv: z.string().min(1).max(64),
      maxViews: z.number().int().min(1).max(MAX_SHARE_VIEWS),
      ttlMs: z.number().int().min(MIN_SHARE_TTL_MS).max(MAX_SHARE_TTL_MS),
    })
  )
  .handler(({ context, data }) =>
    createShare(db, context.actor, data, requestMeta())
  );

/** Public. A POST so link-preview bots that only GET the page can't burn a view. */
export const consumeShareFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(20).max(200) }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    return consumeShare(db, data.id, new Date(), requestMeta());
  });
