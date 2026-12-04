import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import {
  listAssignableUsers,
  listProjectAccess,
} from "@/server/domain/access-admin";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/projects/$projectId/access")({
  server: {
    handlers: {
      GET: apiRoute(z.object({ projectId: id }), async ({ actor, data }) => {
        const [access, users] = await Promise.all([
          listProjectAccess(db, actor, data.projectId),
          listAssignableUsers(db, actor),
        ]);
        return { access, users };
      }),
    },
  },
});
