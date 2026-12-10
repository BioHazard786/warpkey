import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import {
  grantCredential,
  revokeCredentialGrant,
} from "@/server/domain/access-admin";
import { grantCredentialSchema, id } from "@/server/schemas";

const revokeSchema = z.object({ credentialId: id, userId: id });

export const Route = createFileRoute(
  "/api/v1/credentials/$credentialId/grants/$userId"
)({
  server: {
    handlers: {
      DELETE: apiRoute(revokeSchema, ({ actor, data }) =>
        revokeCredentialGrant(db, actor, data.credentialId, data.userId)
      ),
      PUT: apiRoute(grantCredentialSchema, ({ actor, data }) =>
        grantCredential(
          db,
          actor,
          data.credentialId,
          data.userId,
          data.permission,
          data.expiresAt
        )
      ),
    },
  },
});
