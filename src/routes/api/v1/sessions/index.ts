import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { listSessions } from "@/server/domain/sessions";

export const Route = createFileRoute("/api/v1/sessions/")({
  server: {
    handlers: {
      GET: apiRoute(z.object({}), ({ actor, sessionId }) =>
        listSessions(db, actor.id, sessionId)
      ),
    },
  },
});
