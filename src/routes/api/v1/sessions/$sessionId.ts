import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { revokeSession } from "@/server/domain/sessions";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/sessions/$sessionId")({
  server: {
    handlers: {
      DELETE: apiRoute(z.object({ sessionId: id }), ({ actor, data }) =>
        revokeSession(db, actor.id, data.sessionId)
      ),
    },
  },
});
