import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { apiCredentialInput } from "@/server/api-schemas";
import { createCredential } from "@/server/domain/credentials";
import { id } from "@/server/schemas";
import { getKeyRing } from "@/server/vault";

const schema = z.object({ input: apiCredentialInput, projectId: id });

export const Route = createFileRoute("/api/v1/projects/$projectId/credentials")(
  {
    server: {
      handlers: {
        POST: apiRoute(schema, async ({ actor, data }) =>
          createCredential(
            db,
            await getKeyRing(),
            actor,
            data.projectId,
            data.input
          )
        ),
      },
    },
  }
);
