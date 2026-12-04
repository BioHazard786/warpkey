import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { listVersions } from "@/server/domain/credentials";
import { id } from "@/server/schemas";

export const Route = createFileRoute(
  "/api/v1/credentials/$credentialId/versions"
)({
  server: {
    handlers: {
      GET: apiRoute(z.object({ credentialId: id }), ({ actor, data }) =>
        listVersions(db, actor, data.credentialId)
      ),
    },
  },
});
