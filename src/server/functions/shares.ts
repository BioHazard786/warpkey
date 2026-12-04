import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { db } from "@/db";
import { consumeShare, createShare } from "@/server/domain/shares";
import { authMiddleware } from "@/server/middleware";
import { createShareSchema } from "@/server/schemas";
import { requestMeta } from "@/server/vault";

export const createShareFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createShareSchema)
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
