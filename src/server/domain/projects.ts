import { and, count, eq, isNull, sql } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import {
  credential,
  credentialGrant,
  project,
  projectMember,
  workspaceSettings,
} from "@/db/schema";
import { hasRole } from "@/lib/roles";

import {
  assertProjectPermission,
  getProjectPermission,
  unexpired,
} from "./access";
import type { Permission } from "./access";
import { auditInsert } from "./audit";
import { ForbiddenError, InvalidInputError, NotFoundError } from "./errors";
import type { Actor } from "./members";

export const getSettings = async (db: Db) => {
  const [row] = await db.select().from(workspaceSettings).limit(1);
  return (
    row ?? {
      membersCanCreateProjects: false,
      name: "Warpkey",
      requireStrongAuth: false,
    }
  );
};

interface ProjectInput {
  clientName?: string;
  description?: string;
  name: string;
}

/** The editable columns, trimmed, with blanks stored as null. */
const projectFields = (input: ProjectInput) => {
  const name = input.name.trim();
  if (!name) {
    throw new InvalidInputError("Project name is required.");
  }
  return {
    clientName: input.clientName?.trim() || null,
    description: input.description?.trim() || null,
    name,
  };
};

export const createProject = async (
  db: Db,
  actor: Actor,
  input: ProjectInput
) => {
  const settings = await getSettings(db);
  if (!(hasRole(actor.role, "admin") || settings.membersCanCreateProjects)) {
    throw new ForbiddenError("Only admins can create projects.");
  }
  const fields = projectFields(input);
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(project).values({ ...fields, createdBy: actor.id, id }),
    db.insert(projectMember).values({
      grantedBy: actor.id,
      projectId: id,
      role: "manager",
      userId: actor.id,
    }),
    auditInsert(db, {
      action: "project.create",
      actorId: actor.id,
      projectId: id,
      targetId: id,
      targetType: "project",
    }),
  ]);
  const [created] = await db.select().from(project).where(eq(project.id, id));
  return created;
};

export interface ProjectListItem {
  access: "workspace" | "project" | "credential";
  archivedAt: Date | null;
  clientName: string | null;
  description: string | null;
  id: string;
  name: string;
  /** null means the user can only see credentials directly shared with them. */
  permission: Permission | null;
}

export const listProjects = async (
  db: Db,
  actor: Actor,
  { includeArchived = false }: { includeArchived?: boolean } = {}
): Promise<ProjectListItem[]> => {
  const visible = (archivedAt: Date | null) => includeArchived || !archivedAt;

  if (hasRole(actor.role, "admin")) {
    const rows = await db
      .select()
      .from(project)
      .where(includeArchived ? undefined : isNull(project.archivedAt))
      .orderBy(project.name);
    return rows.map((p) => ({
      access: "workspace",
      archivedAt: p.archivedAt,
      clientName: p.clientName,
      description: p.description,
      id: p.id,
      name: p.name,
      permission: "manager",
    }));
  }

  const [member, granted] = await Promise.all([
    db
      .select({ p: project, role: projectMember.role })
      .from(projectMember)
      .innerJoin(project, eq(project.id, projectMember.projectId))
      .where(
        and(
          eq(projectMember.userId, actor.id),
          unexpired(projectMember.expiresAt)
        )
      ),
    db
      .select({ p: project })
      .from(credentialGrant)
      .innerJoin(credential, eq(credential.id, credentialGrant.credentialId))
      .innerJoin(project, eq(project.id, credential.projectId))
      .where(
        and(
          eq(credentialGrant.userId, actor.id),
          unexpired(credentialGrant.expiresAt)
        )
      ),
  ]);

  const byId = new Map<string, ProjectListItem>();
  for (const { p } of granted) {
    byId.set(p.id, {
      access: "credential",
      archivedAt: p.archivedAt,
      clientName: p.clientName,
      description: p.description,
      id: p.id,
      name: p.name,
      permission: null,
    });
  }
  for (const { p, role } of member) {
    byId.set(p.id, {
      access: "project",
      archivedAt: p.archivedAt,
      clientName: p.clientName,
      description: p.description,
      id: p.id,
      name: p.name,
      permission: role,
    });
  }
  return [...byId.values()]
    .filter((p) => visible(p.archivedAt))
    .toSorted((a, b) => a.name.localeCompare(b.name));
};

/** Credentials and rotations due per project, for every project at once. */
const credentialCounts = async (db: Db) => {
  const rows = await db
    .select({
      credentials: count(),
      projectId: credential.projectId,
      rotationDue: sql<number>`coalesce(sum(${credential.needsRotation}), 0)`,
    })
    .from(credential)
    .groupBy(credential.projectId);
  return new Map(rows.map((r) => [r.projectId, r]));
};

/** The people added to each project, for every project at once. */
const projectMembers = (db: Db) =>
  db
    .select({
      id: user.id,
      image: user.image,
      name: user.name,
      projectId: projectMember.projectId,
    })
    .from(projectMember)
    .innerJoin(user, eq(user.id, projectMember.userId))
    .where(
      and(
        unexpired(projectMember.expiresAt),
        // Owners and admins are in every project anyway, as on the access tab.
        sql`coalesce(${user.role}, 'member') = 'member'`
      )
    )
    .orderBy(user.name);

/**
 * The project list plus whether this actor may create one. Counts are left out
 * of projects seen only through a credential grant: they'd tell of the rest.
 * Members are for managers only, like the access tab.
 */
export const getProjectsOverview = async (
  db: Db,
  actor: Actor,
  options?: { includeArchived?: boolean }
) => {
  const [settings, projects, counts, members] = await Promise.all([
    getSettings(db),
    listProjects(db, actor, options),
    credentialCounts(db),
    projectMembers(db),
  ]);
  return {
    canCreate: actor.role !== "member" || settings.membersCanCreateProjects,
    projects: projects.map((p) => {
      const c = counts.get(p.id);
      return p.access === "credential"
        ? { ...p, credentials: null, members: [], rotationDue: null }
        : {
            ...p,
            credentials: c?.credentials ?? 0,
            members:
              p.permission === "manager"
                ? members.flatMap(({ projectId, ...m }) =>
                    projectId === p.id ? [m] : []
                  )
                : [],
            rotationDue: Number(c?.rotationDue ?? 0),
          };
    }),
  };
};

/** A project is visible if you have a project role or a grant on one of its credentials. */
export const getProject = async (db: Db, actor: Actor, projectId: string) => {
  const permission = await getProjectPermission(db, actor, projectId);
  const [row] = await db
    .select()
    .from(project)
    .where(eq(project.id, projectId))
    .limit(1);
  if (!row) {
    throw new NotFoundError("Project not found.");
  }
  if (permission) {
    return { ...row, permission };
  }
  const [grant] = await db
    .select({ id: credentialGrant.credentialId })
    .from(credentialGrant)
    .innerJoin(credential, eq(credential.id, credentialGrant.credentialId))
    .where(
      and(
        eq(credential.projectId, projectId),
        eq(credentialGrant.userId, actor.id),
        unexpired(credentialGrant.expiresAt)
      )
    )
    .limit(1);
  if (!grant) {
    throw new NotFoundError("Project not found.");
  }
  return { ...row, permission: null };
};

export const updateProject = async (
  db: Db,
  actor: Actor,
  projectId: string,
  input: ProjectInput
): Promise<void> => {
  await assertProjectPermission(db, actor, projectId, "manager");
  await db.batch([
    db
      .update(project)
      .set(projectFields(input))
      .where(eq(project.id, projectId)),
    auditInsert(db, {
      action: "project.update",
      actorId: actor.id,
      projectId,
      targetId: projectId,
      targetType: "project",
    }),
  ]);
};

export const archiveProject = async (
  db: Db,
  actor: Actor,
  projectId: string,
  archived: boolean
): Promise<void> => {
  await assertProjectPermission(db, actor, projectId, "manager");
  await db.batch([
    db
      .update(project)
      .set({ archivedAt: archived ? new Date() : null })
      .where(eq(project.id, projectId)),
    auditInsert(db, {
      action: archived ? "project.archive" : "project.unarchive",
      actorId: actor.id,
      projectId,
      targetId: projectId,
      targetType: "project",
    }),
  ]);
};
