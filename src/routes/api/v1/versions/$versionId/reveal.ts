import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { revealVersion } from "@/server/domain/credentials";
import { getKeyRing, requestMeta } from "@/server/vault";

const schema = z.object({ versionId: z.coerce.number().int() });

/** An earlier version's secret, audited as a reveal. */
export const Route = createFileRoute("/api/v1/versions/$versionId/reveal")({
  server: {
    handlers: {
      POST: apiRoute(schema, async ({ actor, data }) =>
        revealVersion(
          db,
          await getKeyRing(),
          actor,
          data.versionId,
          requestMeta()
        )
      ),
    },
  },
});
