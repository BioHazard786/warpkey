import { db } from "@/db";
import { auth } from "@/lib/auth";

import { createApi } from "./api";
import { assertStrongAuth } from "./domain/strong-auth";

export const apiRoute = createApi(auth, (actor) =>
  assertStrongAuth(db, actor.id)
);
