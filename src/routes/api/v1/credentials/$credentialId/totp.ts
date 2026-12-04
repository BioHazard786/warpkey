import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { getTotpCode } from "@/server/domain/credentials";
import { id } from "@/server/schemas";
import { getKeyRing, requestMeta } from "@/server/vault";

export const Route = createFileRoute("/api/v1/credentials/$credentialId/totp")({
  server: {
    handlers: {
      POST: apiRoute(z.object({ credentialId: id }), async ({ actor, data }) =>
        getTotpCode(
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
