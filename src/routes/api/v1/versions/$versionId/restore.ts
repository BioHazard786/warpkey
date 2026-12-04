import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { restoreVersion } from "@/server/domain/credentials";
import { getKeyRing } from "@/server/vault";

const schema = z.object({ versionId: z.coerce.number().int() });

export const Route = createFileRoute("/api/v1/versions/$versionId/restore")({
  server: {
    handlers: {
      POST: apiRoute(schema, async ({ actor, data }) =>
        restoreVersion(db, await getKeyRing(), actor, data.versionId)
      ),
    },
  },
});
