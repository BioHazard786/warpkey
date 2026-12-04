import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { archiveProject } from "@/server/domain/projects";
import { id } from "@/server/schemas";

const schema = z.object({ archived: z.boolean(), projectId: id });

export const Route = createFileRoute("/api/v1/projects/$projectId/archive")({
  server: {
    handlers: {
      POST: apiRoute(schema, ({ actor, data }) =>
        archiveProject(db, actor, data.projectId, data.archived)
      ),
    },
  },
});
