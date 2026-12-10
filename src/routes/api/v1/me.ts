import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { sessionApiRoute } from "@/server/api-route";
import { needsStrongAuth } from "@/server/domain/strong-auth";

// Not held to the sign-in policy, so the app can tell someone what to set up.
export const Route = createFileRoute("/api/v1/me")({
  server: {
    handlers: {
      GET: sessionApiRoute(z.object({}), async ({ actor }) => ({
        ...actor,
        strongAuthRequired: await needsStrongAuth(db, actor.id),
      })),
    },
  },
});
