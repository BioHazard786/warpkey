import { db } from "@/db";
import { auth } from "@/lib/auth";

import { createApi } from "./api";
import { assertStrongAuth } from "./domain/strong-auth";

export const apiRoute = createApi(auth, (actor) =>
  assertStrongAuth(db, actor.id)
);

/**
 * Signed in, but not yet held to the strong sign-in policy, like the web's
 * `sessionMiddleware`. Only for what someone needs in order to satisfy it.
 */
export const sessionApiRoute = createApi(auth);
