import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { createProject, getProjectsOverview } from "@/server/domain/projects";
import { createProjectSchema } from "@/server/schemas";

const listSchema = z.object({ includeArchived: z.stringbool().optional() });

export const Route = createFileRoute("/api/v1/projects/")({
  server: {
    handlers: {
      GET: apiRoute(listSchema, ({ actor, data }) =>
        getProjectsOverview(db, actor, data)
      ),
      POST: apiRoute(createProjectSchema, ({ actor, data }) =>
        createProject(db, actor, data)
      ),
    },
  },
});
