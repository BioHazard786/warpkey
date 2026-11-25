import { and, eq, gt } from "drizzle-orm";

import { session } from "@/db/auth-schema";
import type { Db } from "@/db/client";

import { NotFoundError } from "./errors";

/** The caller's live sessions. Tokens never leave the server. */
export const listSessions = async (
  db: Db,
  userId: string,
  currentSessionId: string
) => {
  const rows = await db
    .select({
      createdAt: session.createdAt,
      id: session.id,
      userAgent: session.userAgent,
    })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(session.createdAt);
  return rows.map((row) => ({ ...row, current: row.id === currentSessionId }));
};

export const revokeSession = async (
  db: Db,
  userId: string,
  sessionId: string
): Promise<void> => {
  const [row] = await db
    .select({ id: session.id })
    .from(session)
    .where(and(eq(session.id, sessionId), eq(session.userId, userId)))
    .limit(1);
  if (!row) {
    throw new NotFoundError("Session not found.");
  }
  await db.delete(session).where(eq(session.id, sessionId));
};
