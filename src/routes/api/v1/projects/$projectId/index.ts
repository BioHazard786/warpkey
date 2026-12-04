import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { listCredentials } from "@/server/domain/credentials";
import { getProject } from "@/server/domain/projects";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/projects/$projectId/")({
  server: {
    handlers: {
      GET: apiRoute(z.object({ projectId: id }), async ({ actor, data }) => {
        const [credentials, project] = await Promise.all([
          listCredentials(db, actor, data.projectId),
          getProject(db, actor, data.projectId),
        ]);
        return { credentials, project };
      }),
    },
  },
});
