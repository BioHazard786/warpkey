import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeaders } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import { LAST_METHOD_COOKIE, parseLastMethod } from "@/lib/sign-in-methods";
import { listSessions, revokeSession } from "@/server/domain/sessions";
import { hasUsers } from "@/server/domain/signup";
import { getSecurity, needsStrongAuth } from "@/server/domain/strong-auth";
import { sessionMiddleware } from "@/server/middleware";
import { getSessionActor } from "@/server/session";

export const getCurrentUser = createServerFn({ method: "GET" }).handler(
  async () => {
    const actor = await getSessionActor();
    return (
      actor && {
        ...actor,
        strongAuthRequired: await needsStrongAuth(db, actor.id),
      }
    );
  }
);

export const getSecurityFn = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(({ context }) => getSecurity(db, context.actor.id));

/** What the public pages need to know about this deployment. */
export const getPublicConfig = createServerFn({ method: "GET" }).handler(
  async () => ({
    github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    lastMethod: parseLastMethod(getCookie(LAST_METHOD_COOKIE)),
    needsSetup: !(await hasUsers(db)),
    setupTokenRequired: Boolean(env.SETUP_TOKEN),
  })
);

export const listSessionsFn = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(async ({ context }) => {
    const current = await auth.api.getSession({
      headers: getRequestHeaders(),
    });
    return listSessions(db, context.actor.id, current?.session.id ?? "");
  });

export const revokeSessionFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .validator(z.object({ sessionId: z.string().min(1).max(100) }))
  .handler(async ({ context, data }) => {
    await revokeSession(db, context.actor.id, data.sessionId);
    return { ok: true };
  });
