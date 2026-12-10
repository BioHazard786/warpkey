import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { credential, shareLink } from "@/db/schema";
import {
  MAX_BUNDLE_CIPHERTEXT,
  MAX_SHARE_CIPHERTEXT,
} from "@/lib/share-crypto";

import { assertCredentialPermission, assertProjectPermission } from "./access";
import { auditInsert } from "./audit";
import { InvalidInputError, InvalidLinkError } from "./errors";
import type { Actor } from "./members";
import { generateToken, hashToken } from "./tokens";

export const MAX_SHARE_VIEWS = 10;
export const MIN_SHARE_TTL_MS = 5 * 60_000;
export const MAX_SHARE_TTL_MS = 7 * 24 * 60 * 60_000;
/** Wrong PIN guesses before the link deletes itself. */
export const MAX_PIN_FAILURES = 5;

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

interface BlobInput {
  ciphertext: string;
  iv: string;
  maxViews: number;
  /** Both or neither: a PIN-locked link (see share-crypto). */
  pinProof?: string;
  pinSalt?: string;
  ttlMs: number;
}

interface ShareInput extends BlobInput {
  credentialId: string;
}

interface ProjectShareInput extends BlobInput {
  projectId: string;
}

const validate = (input: BlobInput, maxCiphertext: number) => {
  const { ciphertext, iv, maxViews, pinProof, pinSalt, ttlMs } = input;
  const ok =
    Number.isInteger(maxViews) &&
    maxViews >= 1 &&
    maxViews <= MAX_SHARE_VIEWS &&
    ttlMs >= MIN_SHARE_TTL_MS &&
    ttlMs <= MAX_SHARE_TTL_MS &&
    ciphertext.length > 0 &&
    ciphertext.length <= maxCiphertext &&
    iv.length > 0 &&
    iv.length <= 64 &&
    Boolean(pinProof) === Boolean(pinSalt) &&
    (pinProof?.length ?? 0) <= 100 &&
    (pinSalt?.length ?? 0) <= 100;
  if (!ok) {
    throw new InvalidInputError("Invalid share link settings.");
  }
};

/** One batch, so a link never exists without its audit row. */
const store = async (
  db: Db,
  actor: Actor,
  input: BlobInput,
  target: { credentialId: string | null; projectId: string },
  meta: RequestMeta
) => {
  const id = generateToken();
  const expiresAt = new Date(Date.now() + input.ttlMs);
  const kind = target.credentialId ? "credential" : "project";
  await db.batch([
    db.insert(shareLink).values({
      ciphertext: input.ciphertext,
      createdBy: actor.id,
      credentialId: target.credentialId,
      expiresAt,
      id,
      iv: input.iv,
      kind,
      maxViews: input.maxViews,
      pinProofHash: input.pinProof ? await hashToken(input.pinProof) : null,
      pinSalt: input.pinSalt ?? null,
      projectId: target.projectId,
    }),
    auditInsert(db, {
      action: "share.create",
      actorId: actor.id,
      ip: meta.ip,
      meta: { maxViews: input.maxViews, pin: Boolean(input.pinProof) },
      projectId: target.projectId,
      targetId: target.credentialId ?? target.projectId,
      targetType: kind,
      userAgent: meta.userAgent,
    }),
  ]);
  return { expiresAt, id };
};

/** Stores a blob the browser already encrypted. Needs viewer access (the same bar as revealing). */
export const createShare = async (
  db: Db,
  actor: Actor,
  input: ShareInput,
  meta: RequestMeta = {}
): Promise<{ expiresAt: Date; id: string }> => {
  validate(input, MAX_SHARE_CIPHERTEXT);
  await assertCredentialPermission(db, actor, input.credentialId, "viewer");
  const [{ projectId }] = await db
    .select({ projectId: credential.projectId })
    .from(credential)
    .where(eq(credential.id, input.credentialId));
  return store(
    db,
    actor,
    input,
    { credentialId: input.credentialId, projectId },
    meta
  );
};

/** A whole project's credentials at once, for handing a project back. Managers only. */
export const createProjectShare = async (
  db: Db,
  actor: Actor,
  input: ProjectShareInput,
  meta: RequestMeta = {}
): Promise<{ expiresAt: Date; id: string }> => {
  validate(input, MAX_BUNDLE_CIPHERTEXT);
  await assertProjectPermission(db, actor, input.projectId, "manager");
  return store(
    db,
    actor,
    input,
    { credentialId: null, projectId: input.projectId },
    meta
  );
};

/**
 * Public, and changes nothing: whether the link wants a PIN (and its salt, to
 * compute the proof), so the page can ask before spending a view.
 */
export const shareInfo = async (
  db: Db,
  id: string,
  now = new Date()
): Promise<{ kind: "credential" | "project"; pinSalt: string | null }> => {
  const [row] = await db
    .select({ kind: shareLink.kind, pinSalt: shareLink.pinSalt })
    .from(shareLink)
    .where(
      and(
        eq(shareLink.id, id),
        gt(shareLink.expiresAt, now),
        sql`${shareLink.views} < ${shareLink.maxViews}`
      )
    )
    .limit(1);
  if (!row) {
    throw new InvalidLinkError();
  }
  return row;
};

/** Counts a wrong guess; at the limit the link is gone for good. */
const wrongPin = async (
  db: Db,
  id: string,
  meta: RequestMeta
): Promise<never> => {
  const [row] = await db
    .update(shareLink)
    .set({ pinFailures: sql`${shareLink.pinFailures} + 1` })
    .where(
      and(eq(shareLink.id, id), lt(shareLink.pinFailures, MAX_PIN_FAILURES))
    )
    .returning();
  if (!row) {
    throw new InvalidLinkError();
  }
  const left = MAX_PIN_FAILURES - row.pinFailures;
  if (left <= 0) {
    await db.delete(shareLink).where(eq(shareLink.id, id));
  }
  await auditInsert(db, {
    action: "share.pin_failed",
    actorId: null,
    ip: meta.ip,
    meta: { failures: row.pinFailures },
    projectId: row.projectId,
    targetId: row.credentialId ?? row.projectId,
    targetType: row.kind,
    userAgent: meta.userAgent,
  });
  throw left > 0
    ? new InvalidInputError(
        `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left.`
      )
    : new InvalidLinkError("Too many wrong PINs. This link no longer works.");
};

/**
 * Public (no session). One atomic UPDATE both checks the limits (and the PIN
 * proof, when there is one) and counts the view, so concurrent requests can
 * never exceed maxViews. Unknown, expired and used-up links all fail identically.
 */
export const consumeShare = async (
  db: Db,
  id: string,
  now = new Date(),
  meta: RequestMeta = {},
  pinProof?: string
): Promise<{ ciphertext: string; iv: string }> => {
  const proofHash = pinProof ? await hashToken(pinProof) : null;
  const [row] = await db
    .update(shareLink)
    .set({ views: sql`${shareLink.views} + 1` })
    .where(
      and(
        eq(shareLink.id, id),
        gt(shareLink.expiresAt, now),
        sql`${shareLink.views} < ${shareLink.maxViews}`,
        or(
          isNull(shareLink.pinProofHash),
          eq(shareLink.pinProofHash, proofHash ?? "")
        )
      )
    )
    .returning();
  if (!row) {
    // A live link that refused the update was a wrong (or missing) PIN.
    await shareInfo(db, id, now);
    return wrongPin(db, id, meta);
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
    targetId: row.credentialId ?? row.projectId,
    targetType: row.kind,
    userAgent: meta.userAgent,
  });
  return { ciphertext: row.ciphertext, iv: row.iv };
};
