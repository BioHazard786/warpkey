import { and, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { auditLog, credential, credentialVersion, project } from "@/db/schema";
import { hasRole } from "@/lib/roles";

import { assertProjectPermission } from "./access";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import { ForbiddenError } from "./errors";

/** Audit actions that put a secret in front of someone. */
export const REVEAL_ACTIONS = [
  "credential.reveal",
  "credential.download",
  "credential.totp",
];

export interface ExposedCredential {
  /** Revealed after its secret last changed, so that person may still know it. */
  exposed: boolean;
  id: string;
  lastRevealedAt: Date;
  needsRotation: boolean;
  projectId: string;
  projectName: string;
  secretChangedAt: Date;
  title: string;
}

/**
 * Every still-existing credential this person has revealed, optionally in one
 * project. A version row is written only when the secret changes, so the newest
 * one that touched a main secret dates the last rotation; without any, the
 * secret is as old as the credential.
 */
export const revealedBy = async (
  db: Db,
  userId: string,
  projectId?: string
): Promise<ExposedCredential[]> => {
  const rows = await db
    .select({
      createdAt: credential.createdAt,
      id: credential.id,
      lastRevealedAt: sql<number>`max(${auditLog.createdAt})`,
      // Only a change to a main secret rotates it (as in updateCredential); a notes
      // edit leaves the password they saw in place. Older rows didn't record fields.
      lastVersionAt: sql<
        number | null
      >`(select max(${credentialVersion.createdAt}) from ${credentialVersion} where ${credentialVersion.credentialId} = ${credential.id} and (${credentialVersion.changedFields} is null or exists (select 1 from json_each(${credentialVersion.changedFields}) where value in ('password', 'apiKey', 'privateKey', 'env'))))`,
      needsRotation: credential.needsRotation,
      projectId: credential.projectId,
      projectName: project.name,
      title: credential.title,
    })
    .from(auditLog)
    .innerJoin(credential, eq(credential.id, auditLog.targetId))
    .innerJoin(project, eq(project.id, credential.projectId))
    .where(
      and(
        eq(auditLog.actorId, userId),
        eq(auditLog.targetType, "credential"),
        inArray(auditLog.action, REVEAL_ACTIONS),
        projectId ? eq(credential.projectId, projectId) : undefined
      )
    )
    .groupBy(credential.id)
    .orderBy(project.name, credential.title);
  return rows
    .map(({ createdAt, lastVersionAt, ...row }) => {
      const lastRevealedAt = new Date(row.lastRevealedAt);
      const secretChangedAt = lastVersionAt
        ? new Date(lastVersionAt)
        : createdAt;
      return {
        ...row,
        exposed: lastRevealedAt >= secretChangedAt,
        lastRevealedAt,
        secretChangedAt,
      };
    })
    .toSorted((a, b) => Number(b.exposed) - Number(a.exposed));
};

/** Admins see everything; a project manager sees what was revealed in their project. */
const assertCanSee = async (db: Db, actor: Actor, projectId?: string) => {
  if (projectId) {
    await assertProjectPermission(db, actor, projectId, "manager");
  } else if (!hasRole(actor.role, "admin")) {
    throw new ForbiddenError();
  }
};

/** The rotation checklist for one person: what they've seen, exposed first. */
export const getBlastRadius = async (
  db: Db,
  actor: Actor,
  userId: string,
  projectId?: string
) => {
  await assertCanSee(db, actor, projectId);
  return revealedBy(db, userId, projectId);
};

/** Flags every credential this person may still know for rotation. */
export const flagExposed = async (
  db: Db,
  actor: Actor,
  userId: string,
  projectId?: string
): Promise<{ flagged: number }> => {
  await assertCanSee(db, actor, projectId);
  const seen = await revealedBy(db, userId, projectId);
  const ids = seen.flatMap((c) =>
    c.exposed && !c.needsRotation ? [c.id] : []
  );
  if (ids.length === 0) {
    return { flagged: 0 };
  }
  await db.batch([
    db
      .update(credential)
      .set({ needsRotation: true })
      .where(inArray(credential.id, ids)),
    auditInsert(db, {
      action: "member.exposure_flag",
      actorId: actor.id,
      meta: { flagged: ids.length, ...(projectId ? { projectId } : {}) },
      projectId: projectId ?? null,
      targetId: userId,
      targetType: "user",
    }),
  ]);
  return { flagged: ids.length };
};
