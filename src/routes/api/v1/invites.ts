import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { createInvite } from "@/server/domain/invites";
import { linkUrl } from "@/server/link-url";
import { createInviteSchema } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/invites")({
  server: {
    handlers: {
      POST: apiRoute(createInviteSchema, async ({ actor, data }) => {
        const { expiresAt, token } = await createInvite(db, actor, data);
        return { expiresAt, url: linkUrl("invite", token) };
      }),
    },
  },
});
