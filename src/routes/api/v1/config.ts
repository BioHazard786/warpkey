import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { db } from "@/db";
import { json } from "@/server/api";
import { hasUsers } from "@/server/domain/signup";

/** Public: what a native client needs before anyone has signed in. */
export const Route = createFileRoute("/api/v1/config")({
  server: {
    handlers: {
      GET: async () =>
        json({
          app: "warpkey",
          googleClientId:
            env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
              ? env.GOOGLE_CLIENT_ID
              : null,
          needsSetup: !(await hasUsers(db)),
        }),
    },
  },
});
