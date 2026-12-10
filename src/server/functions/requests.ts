import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { db } from "@/db";
import {
  createRequestSchema,
  createSecretRequest,
  fulfilSecretRequest,
  getSecretRequest,
  listSecretRequests,
  requestAnswerSchema,
  revokeSecretRequest,
} from "@/server/domain/requests";
import { linkUrl } from "@/server/link-url";
import { authMiddleware } from "@/server/middleware";
import { id } from "@/server/schemas";
import { getKeyRing, requestMeta } from "@/server/vault";

const token = z.string().min(20).max(200);

export const createSecretRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(createRequestSchema)
  .handler(async ({ context, data }) => {
    const { expiresAt, token: raw } = await createSecretRequest(
      db,
      context.actor,
      data
    );
    return { expiresAt, url: linkUrl("r", raw) };
  });

export const listSecretRequestsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ projectId: id }))
  .handler(({ context, data }) =>
    listSecretRequests(db, context.actor, data.projectId)
  );

export const revokeSecretRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id }))
  .handler(async ({ context, data }) => {
    await revokeSecretRequest(db, context.actor, data.id);
    return { ok: true };
  });

/** Public: what the client is being asked for. */
export const getSecretRequestFn = createServerFn({ method: "GET" })
  .validator(z.object({ token }))
  .handler(({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    return getSecretRequest(db, data.token);
  });

/** Public: the client's answer. Single use; the domain claims the link atomically. */
export const fulfilSecretRequestFn = createServerFn({ method: "POST" })
  .validator(z.object({ answer: requestAnswerSchema, token }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    await fulfilSecretRequest(
      db,
      await getKeyRing(),
      data.token,
      data.answer,
      requestMeta()
    );
    return { ok: true };
  });
