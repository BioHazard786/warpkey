import { and, eq, isNotNull, lt, lte, sql } from "drizzle-orm";

import { deviceCode } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import {
  authLink,
  credential,
  credentialGrant,
  projectMember,
  shareLink,
} from "@/db/schema";

import { auditInsert } from "./audit";
import { purgeSecretRequests } from "./requests";

/**
 * Daily housekeeping, run from the Worker's cron trigger:
 * - drop invite/reset links, share links, secret requests and sign-in codes that have expired
 * - remove time-bound project and credential access that has ended
 * - flag credentials whose rotate-by date has passed
 */
export const runMaintenance = async (db: Db, now = new Date()) => {
  const purged = await db
    .delete(authLink)
    .where(lt(authLink.expiresAt, now))
    .returning({ id: authLink.id });

  const shares = await db
    .delete(shareLink)
    .where(lt(shareLink.expiresAt, now))
    .returning({ id: shareLink.id });

  // Codes are only removed when redeemed, and abandoned ones never are.
  await db.delete(deviceCode).where(lt(deviceCode.expiresAt, now));

  const members = await db
    .delete(projectMember)
    .where(lt(projectMember.expiresAt, now))
    .returning();
  const grants = await db
    .delete(credentialGrant)
    .where(lt(credentialGrant.expiresAt, now))
    .returning({
      credentialId: credentialGrant.credentialId,
      projectId: sql<string>`(select ${credential.projectId} from ${credential} where ${credential.id} = ${credentialGrant.credentialId})`,
      userId: credentialGrant.userId,
    });
  const expired = [
    ...members.map((m) =>
      auditInsert(db, {
        action: "access.expired",
        actorId: null,
        meta: { userId: m.userId },
        projectId: m.projectId,
        targetId: m.projectId,
        targetType: "project",
      })
    ),
    ...grants.map((g) =>
      auditInsert(db, {
        action: "access.expired",
        actorId: null,
        meta: { userId: g.userId },
        projectId: g.projectId,
        targetId: g.credentialId,
        targetType: "credential",
      })
    ),
  ];
  if (expired.length > 0) {
    await db.batch(expired as [(typeof expired)[number], ...typeof expired]);
  }

  const flagged = await db
    .update(credential)
    .set({ needsRotation: true })
    .where(
      and(
        isNotNull(credential.rotateBy),
        lte(credential.rotateBy, now),
        eq(credential.needsRotation, false)
      )
    )
    .returning({ id: credential.id });

  const requestsPurged = await purgeSecretRequests(db, now);

  return {
    accessExpired: expired.length,
    credentialsFlagged: flagged.length,
    linksPurged: purged.length,
    requestsPurged,
    sharesPurged: shares.length,
  };
};
