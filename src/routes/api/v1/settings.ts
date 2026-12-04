import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { getSettings } from "@/server/domain/projects";
import { updateSettings } from "@/server/domain/settings";
import { settingsSchema } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/settings")({
  server: {
    handlers: {
      GET: apiRoute(z.object({}), async () => {
        const { membersCanCreateProjects } = await getSettings(db);
        return { membersCanCreateProjects };
      }),
      PATCH: apiRoute(settingsSchema, ({ actor, data }) =>
        updateSettings(db, actor, data)
      ),
    },
  },
});
