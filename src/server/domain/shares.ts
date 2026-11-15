import { and, eq, gt, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { credential, shareLink } from "@/db/schema";
import { MAX_SHARE_CIPHERTEXT } from "@/lib/share-crypto";

import { assertCredentialPermission } from "./access";
import { auditInsert } from "./audit";
import { InvalidInputError, InvalidLinkError } from "./errors";
import type { Actor } from "./members";
import { generateToken } from "./tokens";

export const MAX_SHARE_VIEWS = 10;
export const MIN_SHARE_TTL_MS = 5 * 60_000;
export const MAX_SHARE_TTL_MS = 7 * 24 * 60 * 60_000;

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

interface ShareInput {
  ciphertext: string;
  credentialId: string;
  iv: string;
  maxViews: number;
  ttlMs: number;
}

const validate = (input: ShareInput) => {
  const { ciphertext, iv, maxViews, ttlMs } = input;
  const ok =
    Number.isInteger(maxViews) &&
    maxViews >= 1 &&
    maxViews <= MAX_SHARE_VIEWS &&
    ttlMs >= MIN_SHARE_TTL_MS &&
    ttlMs <= MAX_SHARE_TTL_MS &&
    ciphertext.length > 0 &&
    ciphertext.length <= MAX_SHARE_CIPHERTEXT &&
    iv.length > 0 &&
    iv.length <= 64;
  if (!ok) {
    throw new InvalidInputError("Invalid share link settings.");
  }
};

/** Stores a blob the browser already encrypted. Needs viewer access (the same bar as revealing). */
export const createShare = async (
  db: Db,
  actor: Actor,
  input: ShareInput,
  meta: RequestMeta = {}
): Promise<{ expiresAt: Date; id: string }> => {
  validate(input);
  await assertCredentialPermission(db, actor, input.credentialId, "viewer");
  const [{ projectId }] = await db
    .select({ projectId: credential.projectId })
    .from(credential)
    .where(eq(credential.id, input.credentialId));

  const id = generateToken();
  const expiresAt = new Date(Date.now() + input.ttlMs);
  // One batch, so a link never exists without its audit row.
  await db.batch([
    db.insert(shareLink).values({
      ciphertext: input.ciphertext,
      createdBy: actor.id,
      credentialId: input.credentialId,
      expiresAt,
      id,
      iv: input.iv,
      maxViews: input.maxViews,
      projectId,
    }),
    auditInsert(db, {
      action: "share.create",
      actorId: actor.id,
      ip: meta.ip,
      meta: { maxViews: input.maxViews },
      projectId,
      targetId: input.credentialId,
      targetType: "credential",
      userAgent: meta.userAgent,
    }),
  ]);
  return { expiresAt, id };
};

/**
 * Public (no session). One atomic UPDATE both checks the limits and counts the
 * view, so concurrent requests can never exceed maxViews. Unknown, expired and
 * used-up links all fail identically.
 */
export const consumeShare = async (
  db: Db,
  id: string,
  now = new Date(),
  meta: RequestMeta = {}
): Promise<{ ciphertext: string; iv: string }> => {
  const [row] = await db
    .update(shareLink)
    .set({ views: sql`${shareLink.views} + 1` })
    .where(
      and(
        eq(shareLink.id, id),
        gt(shareLink.expiresAt, now),
        sql`${shareLink.views} < ${shareLink.maxViews}`
      )
    )
    .returning();
  if (!row) {
    throw new InvalidLinkError();
  }
  if (row.views >= row.maxViews) {
    await db.delete(shareLink).where(eq(shareLink.id, id));
  }
  await auditInsert(db, {
    action: "share.view",
    actorId: null,
    ip: meta.ip,
    meta: { view: row.views },
    projectId: row.projectId,
    targetId: row.credentialId,
    targetType: "credential",
    userAgent: meta.userAgent,
  });
  return { ciphertext: row.ciphertext, iv: row.iv };
};
