import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { revokeSecretRequest } from "@/server/domain/requests";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/requests/$requestId")({
  server: {
    handlers: {
      DELETE: apiRoute(z.object({ requestId: id }), ({ actor, data }) =>
        revokeSecretRequest(db, actor, data.requestId)
      ),
    },
  },
});
