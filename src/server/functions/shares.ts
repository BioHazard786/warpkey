import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { db } from "@/db";
import {
  consumeShare,
  createProjectShare,
  createShare,
  shareInfo,
} from "@/server/domain/shares";
import { authMiddleware } from "@/server/middleware";
import { createProjectShareSchema, createShareSchema } from "@/server/schemas";
import { requestMeta } from "@/server/vault";

const shareId = z.string().min(20).max(200);

export const createShareFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createShareSchema)
  .handler(({ context, data }) =>
    createShare(db, context.actor, data, requestMeta())
  );

export const createProjectShareFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createProjectShareSchema)
  .handler(({ context, data }) =>
    createProjectShare(db, context.actor, data, requestMeta())
  );

/** Public, read-only: does the link want a PIN, and is it one credential or a project. */
export const shareInfoFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: shareId }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    return shareInfo(db, data.id);
  });

/** Public. A POST so link-preview bots that only GET the page can't burn a view. */
export const consumeShareFn = createServerFn({ method: "POST" })
  .validator(
    z.object({ id: shareId, pinProof: z.string().min(1).max(100).optional() })
  )
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    return consumeShare(db, data.id, new Date(), requestMeta(), data.pinProof);
  });
