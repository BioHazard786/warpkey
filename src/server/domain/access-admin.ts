import { and, eq, sql } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import type { AuditMeta } from "@/db/schema";
import {
  credential,
  credentialGrant,
  project,
  projectMember,
} from "@/db/schema";
import { asRole, hasRole } from "@/lib/roles";

import { assertProjectPermission, unexpired } from "./access";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import { ForbiddenError, InvalidInputError, NotFoundError } from "./errors";

const findAssignable = async (db: Db, userId: string) => {
  const [target] = await db
    .select()
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!target) {
    throw new NotFoundError("User not found.");
  }
  if (target.banned) {
    throw new InvalidInputError("That user has been offboarded.");
  }
  return target;
};

const ALREADY_ALL_POWERFUL =
  "Owners and admins already have access to every project.";
const CREATOR_PROTECTED = "The project's creator always manages it.";

/** Null keeps access until revoked; a date must still be ahead. */
const checkExpiry = (expiresAt: Date | null) => {
  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    throw new InvalidInputError("Pick an end date in the future.");
  }
  return expiresAt;
};

const untilMeta = (expiresAt: Date | null): AuditMeta =>
  expiresAt ? { expiresAt: expiresAt.toISOString() } : {};

const projectCreator = async (db: Db, projectId: string) => {
  const [row] = await db
    .select({ createdBy: project.createdBy })
    .from(project)
    .where(eq(project.id, projectId))
    .limit(1);
  return row?.createdBy ?? null;
};

export const setProjectMember = async (
  db: Db,
  actor: Actor,
  projectId: string,
  userId: string,
  role: "manager" | "editor" | "viewer",
  until: Date | null = null
): Promise<void> => {
  await assertProjectPermission(db, actor, projectId, "manager");
  const expiresAt = checkExpiry(until);
  const target = await findAssignable(db, userId);
  if (hasRole(asRole(target.role), "admin")) {
    throw new InvalidInputError(ALREADY_ALL_POWERFUL);
  }
  if (
    (role !== "manager" || expiresAt) &&
    userId === (await projectCreator(db, projectId))
  ) {
    throw new InvalidInputError(CREATOR_PROTECTED);
  }
  await db.batch([
    db
      .insert(projectMember)
      .values({ expiresAt, grantedBy: actor.id, projectId, role, userId })
      .onConflictDoUpdate({
        set: { expiresAt, grantedBy: actor.id, role },
        target: [projectMember.projectId, projectMember.userId],
      }),
    auditInsert(db, {
      action: "access.project.set",
      actorId: actor.id,
      meta: { role, userId, ...untilMeta(expiresAt) },
      projectId,
      targetId: projectId,
      targetType: "project",
    }),
  ]);
};

export const removeProjectMember = async (
  db: Db,
  actor: Actor,
  projectId: string,
  userId: string
): Promise<void> => {
  await assertProjectPermission(db, actor, projectId, "manager");
  const [target] = await db
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (target && hasRole(asRole(target.role), "admin")) {
    throw new InvalidInputError(ALREADY_ALL_POWERFUL);
  }
  if (userId === (await projectCreator(db, projectId))) {
    throw new InvalidInputError(CREATOR_PROTECTED);
  }
  await db.batch([
    db
      .delete(projectMember)
      .where(
        and(
          eq(projectMember.projectId, projectId),
          eq(projectMember.userId, userId)
        )
      ),
    auditInsert(db, {
      action: "access.project.remove",
      actorId: actor.id,
      meta: { userId },
      projectId,
      targetId: projectId,
      targetType: "project",
    }),
  ]);
};

const credentialProject = async (db: Db, credentialId: string) => {
  const [row] = await db
    .select({ projectId: credential.projectId })
    .from(credential)
    .where(eq(credential.id, credentialId))
    .limit(1);
  if (!row) {
    throw new NotFoundError("Credential not found.");
  }
  return row.projectId;
};

/** Only project managers (or admins) can share a credential; a grant can't be re-shared. */
export const grantCredential = async (
  db: Db,
  actor: Actor,
  credentialId: string,
  userId: string,
  permission: "viewer" | "editor",
  until: Date | null = null
): Promise<void> => {
  const expiresAt = checkExpiry(until);
  const projectId = await credentialProject(db, credentialId);
  await assertProjectPermission(db, actor, projectId, "manager").catch(
    (error: unknown) => {
      // A user who can see the credential only via a grant gets Forbidden, not NotFound.
      if (error instanceof NotFoundError) {
        throw new ForbiddenError();
      }
      throw error;
    }
  );
  await findAssignable(db, userId);
  await db.batch([
    db
      .insert(credentialGrant)
      .values({
        credentialId,
        expiresAt,
        grantedBy: actor.id,
        permission,
        userId,
      })
      .onConflictDoUpdate({
        set: { expiresAt, grantedBy: actor.id, permission },
        target: [credentialGrant.credentialId, credentialGrant.userId],
      }),
    auditInsert(db, {
      action: "access.credential.grant",
      actorId: actor.id,
      meta: { permission, userId, ...untilMeta(expiresAt) },
      projectId,
      targetId: credentialId,
      targetType: "credential",
    }),
  ]);
};

export const revokeCredentialGrant = async (
  db: Db,
  actor: Actor,
  credentialId: string,
  userId: string
): Promise<void> => {
  const projectId = await credentialProject(db, credentialId);
  await assertProjectPermission(db, actor, projectId, "manager");
  await db.batch([
    db
      .delete(credentialGrant)
      .where(
        and(
          eq(credentialGrant.credentialId, credentialId),
          eq(credentialGrant.userId, userId)
        )
      ),
    auditInsert(db, {
      action: "access.credential.revoke",
      actorId: actor.id,
      meta: { userId },
      projectId,
      targetId: credentialId,
      targetType: "credential",
    }),
  ]);
};

export const listProjectAccess = async (
  db: Db,
  actor: Actor,
  projectId: string
) => {
  await assertProjectPermission(db, actor, projectId, "manager");
  const [members, grants, createdBy] = await Promise.all([
    db
      .select({
        email: user.email,
        expiresAt: projectMember.expiresAt,
        image: user.image,
        name: user.name,
        role: projectMember.role,
        userId: user.id,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(
          eq(projectMember.projectId, projectId),
          unexpired(projectMember.expiresAt),
          // Owners and admins see every project anyway, so a row for them is noise.
          sql`coalesce(${user.role}, 'member') = 'member'`
        )
      )
      .orderBy(user.name),
    db
      .select({
        credentialId: credential.id,
        credentialTitle: credential.title,
        email: user.email,
        expiresAt: credentialGrant.expiresAt,
        image: user.image,
        name: user.name,
        permission: credentialGrant.permission,
        userId: user.id,
      })
      .from(credentialGrant)
      .innerJoin(credential, eq(credential.id, credentialGrant.credentialId))
      .innerJoin(user, eq(user.id, credentialGrant.userId))
      .where(
        and(
          eq(credential.projectId, projectId),
          unexpired(credentialGrant.expiresAt)
        )
      )
      .orderBy(user.name),
    projectCreator(db, projectId),
  ]);
  return { createdBy, grants, members };
};

/** People a manager can pick when assigning access. */
export const listAssignableUsers = async (db: Db, actor: Actor) => {
  if (!hasRole(actor.role, "admin")) {
    const [managed] = await db
      .select({ projectId: projectMember.projectId })
      .from(projectMember)
      .where(
        and(
          eq(projectMember.userId, actor.id),
          eq(projectMember.role, "manager"),
          unexpired(projectMember.expiresAt)
        )
      )
      .limit(1);
    if (!managed) {
      throw new ForbiddenError();
    }
  }
  const rows = await db
    .select({
      email: user.email,
      id: user.id,
      name: user.name,
      role: user.role,
    })
    .from(user)
    .where(sql`coalesce(${user.banned}, 0) = 0`)
    .orderBy(user.name);
  return rows;
};
