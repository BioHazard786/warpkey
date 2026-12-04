import { and, eq, inArray } from "drizzle-orm";

import { account, session, user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import {
  auditLog,
  credential,
  credentialGrant,
  projectMember,
  shareLink,
} from "@/db/schema";
import { asRole, outranks } from "@/lib/roles";
import { normalizeMethod } from "@/lib/sign-in-methods";

import { requireRole } from "./actor";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import { ForbiddenError, NotFoundError } from "./errors";

export { requireRole } from "./actor";
export type { Actor } from "./actor";
export type { Role } from "@/lib/roles";

export const findUser = async (db: Db, id: string) => {
  const [row] = await db.select().from(user).where(eq(user.id, id)).limit(1);
  if (!row) {
    throw new NotFoundError("User not found.");
  }
  return row;
};

export const listMembers = async (db: Db, actor: Actor) => {
  requireRole(actor, "admin");
  const [rows, accounts] = await Promise.all([
    db
      .select({
        banned: user.banned,
        createdAt: user.createdAt,
        email: user.email,
        id: user.id,
        image: user.image,
        name: user.name,
        role: user.role,
      })
      .from(user)
      .orderBy(user.createdAt),
    db
      .select({ providerId: account.providerId, userId: account.userId })
      .from(account),
  ]);
  return rows.map((row) => ({
    ...row,
    methods: accounts
      .flatMap((a) =>
        a.userId === row.id ? [normalizeMethod(a.providerId)] : []
      )
      .toSorted(),
  }));
};

/** How a user can sign in, e.g. ["google", "password"]. */
export const signInMethods = async (db: Db, userId: string) => {
  const rows = await db
    .select({ providerId: account.providerId })
    .from(account)
    .where(eq(account.userId, userId));
  return rows.map((r) => normalizeMethod(r.providerId)).toSorted();
};

/** Only the owner changes roles, and ownership itself is never reassigned here. */
export const changeRole = async (
  db: Db,
  actor: Actor,
  targetId: string,
  role: "admin" | "member"
): Promise<void> => {
  requireRole(actor, "owner");
  if (role !== "admin" && role !== "member") {
    throw new ForbiddenError("Ownership cannot be reassigned.");
  }
  if (targetId === actor.id) {
    throw new ForbiddenError("You can't change your own role.");
  }
  const target = await findUser(db, targetId);
  if (target.role === "owner") {
    throw new ForbiddenError();
  }
  await db.batch([
    db.update(user).set({ role }).where(eq(user.id, targetId)),
    auditInsert(db, {
      action: "member.role_change",
      actorId: actor.id,
      meta: { from: asRole(target.role), to: role },
      targetId,
      targetType: "user",
    }),
  ]);
};

const REVEAL_ACTIONS = [
  "credential.reveal",
  "credential.download",
  "credential.totp",
];

/**
 * Bans the user, revokes sessions and all access, and flags every credential
 * they ever revealed for rotation. Returns that checklist.
 */
export const offboardMember = async (
  db: Db,
  actor: Actor,
  targetId: string
) => {
  requireRole(actor, "admin");
  if (targetId === actor.id) {
    throw new ForbiddenError("You can't offboard yourself.");
  }
  const target = await findUser(db, targetId);
  if (!outranks(actor.role, asRole(target.role))) {
    throw new ForbiddenError();
  }

  const seen = await db
    .selectDistinct({ id: auditLog.targetId })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.actorId, targetId),
        eq(auditLog.targetType, "credential"),
        inArray(auditLog.action, REVEAL_ACTIONS)
      )
    );
  const seenIds = seen.flatMap((r) => (r.id ? [r.id] : []));
  const rotationRequired = seenIds.length
    ? await db
        .select({
          id: credential.id,
          projectId: credential.projectId,
          title: credential.title,
        })
        .from(credential)
        .where(inArray(credential.id, seenIds))
    : [];

  const statements = [
    db
      .update(user)
      .set({ banReason: "Offboarded", banned: true })
      .where(eq(user.id, targetId)),
    db.delete(session).where(eq(session.userId, targetId)),
    db.delete(projectMember).where(eq(projectMember.userId, targetId)),
    db.delete(credentialGrant).where(eq(credentialGrant.userId, targetId)),
    db.delete(shareLink).where(eq(shareLink.createdBy, targetId)),
    auditInsert(db, {
      action: "member.offboard",
      actorId: actor.id,
      meta: { rotationRequired: rotationRequired.length },
      targetId,
      targetType: "user",
    }),
  ];
  if (rotationRequired.length > 0) {
    statements.push(
      db
        .update(credential)
        .set({ needsRotation: true })
        .where(
          inArray(
            credential.id,
            rotationRequired.map((c) => c.id)
          )
        ) as never
    );
  }
  await db.batch(
    statements as [(typeof statements)[number], ...typeof statements]
  );
  return { rotationRequired };
};
