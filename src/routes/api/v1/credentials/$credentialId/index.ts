import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { apiCredentialPatch } from "@/server/api-schemas";
import {
  deleteCredential,
  getCredential,
  updateCredential,
} from "@/server/domain/credentials";
import { id } from "@/server/schemas";
import { getKeyRing } from "@/server/vault";

const target = z.object({ credentialId: id });
const update = z.object({ credentialId: id, patch: apiCredentialPatch });

export const Route = createFileRoute("/api/v1/credentials/$credentialId/")({
  server: {
    handlers: {
      DELETE: apiRoute(target, ({ actor, data }) =>
        deleteCredential(db, actor, data.credentialId)
      ),
      GET: apiRoute(target, ({ actor, data }) =>
        getCredential(db, actor, data.credentialId)
      ),
      PATCH: apiRoute(update, async ({ actor, data }) =>
        updateCredential(
          db,
          await getKeyRing(),
          actor,
          data.credentialId,
          data.patch
        )
      ),
    },
  },
});
