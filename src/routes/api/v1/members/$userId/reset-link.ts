import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { createResetLink } from "@/server/domain/invites";
import { linkUrl } from "@/server/link-url";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/members/$userId/reset-link")({
  server: {
    handlers: {
      POST: apiRoute(z.object({ userId: id }), async ({ actor, data }) => {
        const { expiresAt, token } = await createResetLink(
          db,
          actor,
          data.userId
        );
        return { expiresAt, url: linkUrl("reset", token) };
      }),
    },
  },
});
