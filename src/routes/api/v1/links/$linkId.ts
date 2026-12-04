import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { revokeLink } from "@/server/domain/invites";
import { id } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/links/$linkId")({
  server: {
    handlers: {
      DELETE: apiRoute(z.object({ linkId: id }), ({ actor, data }) =>
        revokeLink(db, actor, data.linkId)
      ),
    },
  },
});
