import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { listPendingLinks } from "@/server/domain/invites";
import { listMembers } from "@/server/domain/members";

export const Route = createFileRoute("/api/v1/members/")({
  server: {
    handlers: {
      GET: apiRoute(z.object({}), async ({ actor }) => {
        const [links, members] = await Promise.all([
          listPendingLinks(db, actor),
          listMembers(db, actor),
        ]);
        return { links, members };
      }),
    },
  },
});
