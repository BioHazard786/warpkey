import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { createShare } from "@/server/domain/shares";
import { createShareSchema } from "@/server/schemas";
import { requestMeta } from "@/server/vault";

export const Route = createFileRoute(
  "/api/v1/credentials/$credentialId/shares"
)({
  server: {
    handlers: {
      POST: apiRoute(createShareSchema, ({ actor, data }) =>
        createShare(db, actor, data, requestMeta())
      ),
    },
  },
});
