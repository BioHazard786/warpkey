import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import {
  createRequestSchema,
  createSecretRequest,
  listSecretRequests,
} from "@/server/domain/requests";
import { linkUrl } from "@/server/link-url";
import { id } from "@/server/schemas";

/** Ask a client for a secret (POST), or list requests still open (GET). */
export const Route = createFileRoute("/api/v1/projects/$projectId/requests")({
  server: {
    handlers: {
      GET: apiRoute(z.object({ projectId: id }), ({ actor, data }) =>
        listSecretRequests(db, actor, data.projectId)
      ),
      POST: apiRoute(createRequestSchema, async ({ actor, data }) => {
        const { expiresAt, token } = await createSecretRequest(db, actor, data);
        return { expiresAt, url: linkUrl("r", token) };
      }),
    },
  },
});
