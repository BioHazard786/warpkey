import { and, eq, gt, isNull, or } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import {
  credential,
  credentialGrant,
  project,
  projectMember,
} from "@/db/schema";
import { hasRole } from "@/lib/roles";

import { ForbiddenError, NotFoundError } from "./errors";
import type { Actor } from "./members";

export type Permission = "viewer" | "editor" | "manager";

const LEVEL: Record<Permission, number> = { editor: 2, manager: 3, viewer: 1 };

export const atLeast = (
  have: Permission | null,
  need: Permission
): have is Permission => have !== null && LEVEL[have] >= LEVEL[need];

export const strongest = (
  a: Permission | null,
  b: Permission | null
): Permission | null => {
  if (!a) {
    return b;
  }
  if (!b) {
    return a;
  }
  return LEVEL[a] >= LEVEL[b] ? a : b;
};

/** Time-bound access counts only until it expires, even before the cron removes it. */
export const unexpired = (column: SQLiteColumn, now = new Date()) =>
  or(isNull(column), gt(column, now));

const isActive = async (db: Db, userId: string): Promise<boolean> => {
  const [row] = await db
    .select({ banned: user.banned })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return Boolean(row) && !row?.banned;
};

/**
 * Effective permission on a project: workspace owner/admins manage everything,
 * everyone else gets exactly their project role (or nothing).
 */
export const getProjectPermission = async (
  db: Db,
  actor: Actor,
  projectId: string
): Promise<Permission | null> => {
  const isAdmin = hasRole(actor.role, "admin");
  // Independent lookups, so one round of waiting instead of three.
  const [[exists], active, [member]] = await Promise.all([
    db
      .select({ id: project.id })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1),
    isActive(db, actor.id),
    isAdmin
      ? []
      : db
          .select({ role: projectMember.role })
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, projectId),
              eq(projectMember.userId, actor.id),
              unexpired(projectMember.expiresAt)
            )
          )
          .limit(1),
  ]);
  if (!(exists && active)) {
    return null;
  }
  return isAdmin ? "manager" : (member?.role ?? null);
};

export const getCredentialGrant = async (
  db: Db,
  userId: string,
  credentialId: string
): Promise<"viewer" | "editor" | null> => {
  const [grant] = await db
    .select({ permission: credentialGrant.permission })
    .from(credentialGrant)
    .where(
      and(
        eq(credentialGrant.credentialId, credentialId),
        eq(credentialGrant.userId, userId),
        unexpired(credentialGrant.expiresAt)
      )
    )
    .limit(1);
  return grant?.permission ?? null;
};

/** The stronger of the project permission and any direct grant on this credential. */
export const getCredentialPermission = async (
  db: Db,
  actor: Actor,
  credentialId: string
): Promise<Permission | null> => {
  const [row] = await db
    .select({ projectId: credential.projectId })
    .from(credential)
    .where(eq(credential.id, credentialId))
    .limit(1);
  if (!row) {
    return null;
  }
  const [projectPermission, grant] = await Promise.all([
    getProjectPermission(db, actor, row.projectId),
    isActive(db, actor.id).then((ok) =>
      ok ? getCredentialGrant(db, actor.id, credentialId) : null
    ),
  ]);
  return strongest(projectPermission, grant);
};

/**
 * Throws NotFound when the actor has no access at all (so existence isn't
 * leaked) and Forbidden when they have some access but not enough.
 */
export const assertProjectPermission = async (
  db: Db,
  actor: Actor,
  projectId: string,
  minimum: Permission
): Promise<Permission> => {
  const have = await getProjectPermission(db, actor, projectId);
  if (!have) {
    throw new NotFoundError("Project not found.");
  }
  if (!atLeast(have, minimum)) {
    throw new ForbiddenError();
  }
  return have;
};

export const assertCredentialPermission = async (
  db: Db,
  actor: Actor,
  credentialId: string,
  minimum: Permission
): Promise<Permission> => {
  const have = await getCredentialPermission(db, actor, credentialId);
  if (!have) {
    throw new NotFoundError("Credential not found.");
  }
  if (!atLeast(have, minimum)) {
    throw new ForbiddenError();
  }
  return have;
};
