import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";

import { db } from "@/db";
import { LAST_METHOD_COOKIE, parseLastMethod } from "@/lib/sign-in-methods";
import { hasUsers } from "@/server/domain/signup";
import { getSessionActor } from "@/server/session";

export const getCurrentUser = createServerFn({ method: "GET" }).handler(() =>
  getSessionActor()
);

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
