import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { listAuditLog } from "@/server/domain/audit";
import { id } from "@/server/schemas";

const schema = z.object({
  before: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  projectId: id.optional(),
});

export const Route = createFileRoute("/api/v1/audit")({
  server: {
    handlers: {
      GET: apiRoute(schema, ({ actor, data }) => listAuditLog(db, actor, data)),
    },
  },
});
