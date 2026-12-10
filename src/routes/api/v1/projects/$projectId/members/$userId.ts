import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import {
  removeProjectMember,
  setProjectMember,
} from "@/server/domain/access-admin";
import { id, setProjectMemberSchema } from "@/server/schemas";

const removeSchema = z.object({ projectId: id, userId: id });

export const Route = createFileRoute(
  "/api/v1/projects/$projectId/members/$userId"
)({
  server: {
    handlers: {
      DELETE: apiRoute(removeSchema, ({ actor, data }) =>
        removeProjectMember(db, actor, data.projectId, data.userId)
      ),
      PUT: apiRoute(setProjectMemberSchema, ({ actor, data }) =>
        setProjectMember(
          db,
          actor,
          data.projectId,
          data.userId,
          data.role,
          data.expiresAt
        )
      ),
    },
  },
});
