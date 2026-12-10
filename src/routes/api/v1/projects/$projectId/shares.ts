import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { createProjectShare } from "@/server/domain/shares";
import { createProjectShareSchema } from "@/server/schemas";
import { requestMeta } from "@/server/vault";

/** A one-time link to a whole project's credentials, encrypted by the client. */
export const Route = createFileRoute("/api/v1/projects/$projectId/shares")({
  server: {
    handlers: {
      POST: apiRoute(createProjectShareSchema, ({ actor, data }) =>
        createProjectShare(db, actor, data, requestMeta())
      ),
    },
  },
});
