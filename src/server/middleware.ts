import { createMiddleware } from "@tanstack/react-start";

import { db } from "@/db";
import { ForbiddenError } from "@/server/domain/errors";
import { requireRole } from "@/server/domain/members";
import { assertStrongAuth } from "@/server/domain/strong-auth";

import { getSessionActor } from "./session";

/**
 * Signed in, but not yet held to the strong sign-in policy. Only for what
 * someone needs in order to satisfy it; everything else uses `authMiddleware`.
 */
export const sessionMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const actor = await getSessionActor();
    if (!actor) {
      throw new ForbiddenError("Please sign in.");
    }
    return next({ context: { actor } });
  }
);

export const authMiddleware = createMiddleware({ type: "function" })
  .middleware([sessionMiddleware])
  .server(async ({ context, next }) => {
    await assertStrongAuth(db, context.actor.id);
    return next();
  });

export const adminMiddleware = createMiddleware({ type: "function" })
  .middleware([authMiddleware])
  .server(({ context, next }) => {
    requireRole(context.actor, "admin");
    return next();
  });
