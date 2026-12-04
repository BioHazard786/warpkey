import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { revealCredential } from "@/server/domain/credentials";
import { id } from "@/server/schemas";
import { getKeyRing, requestMeta } from "@/server/vault";

export const Route = createFileRoute(
  "/api/v1/credentials/$credentialId/reveal"
)({
  server: {
    handlers: {
      POST: apiRoute(z.object({ credentialId: id }), async ({ actor, data }) =>
        revealCredential(
          db,
          await getKeyRing(),
          actor,
          data.credentialId,
          requestMeta()
        )
      ),
    },
  },
});
