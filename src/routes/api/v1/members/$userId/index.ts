import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { changeRole } from "@/server/domain/members";
import { changeRoleSchema } from "@/server/schemas";

export const Route = createFileRoute("/api/v1/members/$userId/")({
  server: {
    handlers: {
      PATCH: apiRoute(changeRoleSchema, ({ actor, data }) =>
        changeRole(db, actor, data.userId, data.role)
      ),
    },
  },
});
