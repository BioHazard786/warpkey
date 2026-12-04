import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { offboardMember } from "@/server/domain/members";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/members/$userId/offboard")({
  server: {
    handlers: {
      POST: apiRoute(z.object({ userId: id }), async ({ actor, data }) => {
        await offboardMember(db, actor, data.userId);
      }),
    },
  },
});
