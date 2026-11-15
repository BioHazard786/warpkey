// Used only by `bun run auth:generate` to emit src/db/auth-schema.ts.
// It must not import `cloudflare:workers`.
import type { Db } from "@/db/client";

import { createAuth } from "./auth-factory";

export const auth = createAuth({
  baseURL: "http://localhost:3000",
  db: {} as Db,
  secret: "cli-only-secret-not-used-at-runtime-0000000000",
});
