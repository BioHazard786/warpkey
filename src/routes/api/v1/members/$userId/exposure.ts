import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { flagExposed, getBlastRadius } from "@/server/domain/exposure";
import { id } from "@/server/schemas";

const schema = z.object({ projectId: id.optional(), userId: id });

/** What this person has revealed and may still know; POST flags it for rotation. */
export const Route = createFileRoute("/api/v1/members/$userId/exposure")({
  server: {
    handlers: {
      GET: apiRoute(schema, ({ actor, data }) =>
        getBlastRadius(db, actor, data.userId, data.projectId)
      ),
      POST: apiRoute(schema, ({ actor, data }) =>
        flagExposed(db, actor, data.userId, data.projectId)
      ),
    },
  },
});
