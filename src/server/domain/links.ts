import { and, eq, gt, isNull } from "drizzle-orm";

import type { Db } from "@/db/client";
import { authLink } from "@/db/schema";

import { hashToken } from "./tokens";

export type AuthLinkRow = typeof authLink.$inferSelect;

interface FindOptions {
  /** When set, the link must have been issued for this email (case-insensitive). */
  email?: string;
  token: string;
  type: "invite" | "reset";
}

/** Finds an unused, unexpired link by its raw token. */
export const findValidLink = async (
  db: Db,
  { email, token, type }: FindOptions
): Promise<AuthLinkRow | null> => {
  const [link] = await db
    .select()
    .from(authLink)
    .where(
      and(
        eq(authLink.tokenHash, await hashToken(token)),
        eq(authLink.type, type),
        isNull(authLink.usedAt),
        gt(authLink.expiresAt, new Date())
      )
    )
    .limit(1);
  if (!link) {
    return null;
  }
  if (email && link.email !== email.toLowerCase()) {
    return null;
  }
  return link;
};

/** Atomically marks a link used. Returns false if someone else got there first. */
export const consumeLink = async (db: Db, id: string): Promise<boolean> => {
  const rows = await db
    .update(authLink)
    .set({ usedAt: new Date() })
    .where(and(eq(authLink.id, id), isNull(authLink.usedAt)))
    .returning({ id: authLink.id });
  return rows.length === 1;
};
