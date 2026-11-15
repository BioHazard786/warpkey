import { createMiddleware } from "@tanstack/react-start";

import { ForbiddenError } from "@/server/domain/errors";
import { requireRole } from "@/server/domain/members";

import { getSessionActor } from "./session";

export const authMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const actor = await getSessionActor();
    if (!actor) {
      throw new ForbiddenError("Please sign in.");
    }
    return next({ context: { actor } });
  }
);

export const adminMiddleware = createMiddleware({ type: "function" })
  .middleware([authMiddleware])
  .server(({ context, next }) => {
    requireRole(context.actor, "admin");
    return next();
  });
