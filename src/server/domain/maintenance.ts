import { and, eq, isNotNull, lt, lte } from "drizzle-orm";

import { deviceCode } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { authLink, credential, shareLink } from "@/db/schema";

/**
 * Daily housekeeping, run from the Worker's cron trigger:
 * - drop invite/reset links, share links and sign-in codes that have expired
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

  return {
    credentialsFlagged: flagged.length,
    linksPurged: purged.length,
    sharesPurged: shares.length,
  };
};
