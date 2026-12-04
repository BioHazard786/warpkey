import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { downloadAttachment } from "@/server/domain/credentials";
import { id } from "@/server/schemas";
import { getKeyRing, requestMeta } from "@/server/vault";

const schema = z.object({
  credentialId: id,
  fileIndex: z.coerce.number().int().min(0),
});

export const Route = createFileRoute(
  "/api/v1/credentials/$credentialId/attachments/$fileIndex"
)({
  server: {
    handlers: {
      POST: apiRoute(schema, async ({ actor, data }) =>
        downloadAttachment(
          db,
          await getKeyRing(),
          actor,
          data.credentialId,
          data.fileIndex,
          requestMeta()
        )
      ),
    },
  },
});
