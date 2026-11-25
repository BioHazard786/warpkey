import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db";
import {
  credentialInputSchema,
  credentialPatchSchema,
} from "@/lib/credential-types";
import {
  grantCredential,
  listAssignableUsers,
  listProjectAccess,
  removeProjectMember,
  revokeCredentialGrant,
  setProjectMember,
} from "@/server/domain/access-admin";
import { listAuditLog } from "@/server/domain/audit";
import {
  createCredential,
  deleteCredential,
  downloadAttachment,
  getCredential,
  getTotpCode,
  listCredentials,
  listVersions,
  restoreVersion,
  revealCredential,
  updateCredential,
} from "@/server/domain/credentials";
import {
  archiveProject,
  createProject,
  getProject,
  getSettings,
  listProjects,
} from "@/server/domain/projects";
import { getSearchIndex } from "@/server/domain/search";
import { authMiddleware } from "@/server/middleware";
import { getKeyRing, requestMeta } from "@/server/vault";

const id = z.string().min(1).max(100);

// ── projects ────────────────────────────────────────────────────────────────
export const listProjectsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ includeArchived: z.boolean().optional() }).optional())
  .handler(async ({ context, data }) => {
    const [settings, projects] = await Promise.all([
      getSettings(db),
      listProjects(db, context.actor, data),
    ]);
    return {
      canCreate:
        context.actor.role !== "member" || settings.membersCanCreateProjects,
      projects,
    };
  });

export const createProjectFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      clientName: z.string().max(120).optional(),
      description: z.string().max(1000).optional(),
      name: z.string().max(120),
    })
  )
  .handler(({ context, data }) => createProject(db, context.actor, data));

export const getProjectFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ projectId: id }))
  .handler(async ({ context, data }) => {
    const [credentials, project] = await Promise.all([
      listCredentials(db, context.actor, data.projectId),
      getProject(db, context.actor, data.projectId),
    ]);
    return { credentials, project };
  });

export const archiveProjectFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ archived: z.boolean(), projectId: id }))
  .handler(async ({ context, data }) => {
    await archiveProject(db, context.actor, data.projectId, data.archived);
    return { ok: true };
  });

// ── credentials ─────────────────────────────────────────────────────────────
export const createCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ input: credentialInputSchema, projectId: id }))
  .handler(async ({ context, data }) =>
    createCredential(
      db,
      await getKeyRing(),
      context.actor,
      data.projectId,
      data.input
    )
  );

export const getCredentialFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id }))
  .handler(({ context, data }) =>
    getCredential(db, context.actor, data.credentialId)
  );

export const updateCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id, patch: credentialPatchSchema }))
  .handler(async ({ context, data }) => {
    await updateCredential(
      db,
      await getKeyRing(),
      context.actor,
      data.credentialId,
      data.patch
    );
    return { ok: true };
  });

export const deleteCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id }))
  .handler(async ({ context, data }) => {
    await deleteCredential(db, context.actor, data.credentialId);
    return { ok: true };
  });

/** The only way secrets leave the server. Never call this from a loader. */
export const revealCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id }))
  .handler(async ({ context, data }) =>
    revealCredential(
      db,
      await getKeyRing(),
      context.actor,
      data.credentialId,
      requestMeta()
    )
  );

export const downloadAttachmentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id, index: z.number().int().min(0) }))
  .handler(async ({ context, data }) =>
    downloadAttachment(
      db,
      await getKeyRing(),
      context.actor,
      data.credentialId,
      data.index,
      requestMeta()
    )
  );

export const totpFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id }))
  .handler(async ({ context, data }) =>
    getTotpCode(
      db,
      await getKeyRing(),
      context.actor,
      data.credentialId,
      requestMeta()
    )
  );

export const listVersionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id }))
  .handler(({ context, data }) =>
    listVersions(db, context.actor, data.credentialId)
  );

export const restoreVersionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ versionId: z.number().int() }))
  .handler(async ({ context, data }) => {
    await restoreVersion(db, await getKeyRing(), context.actor, data.versionId);
    return { ok: true };
  });

// ── search ──────────────────────────────────────────────────────────────────
/** Metadata only, for the ⌘K palette. Loaded once by the _app layout. */
export const searchIndexFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => getSearchIndex(db, context.actor));

// ── access ──────────────────────────────────────────────────────────────────
export const projectAccessFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ projectId: id }))
  .handler(async ({ context, data }) => {
    const [access, users] = await Promise.all([
      listProjectAccess(db, context.actor, data.projectId),
      listAssignableUsers(db, context.actor),
    ]);
    return { access, users };
  });

export const setProjectMemberFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      projectId: id,
      role: z.enum(["manager", "editor", "viewer"]),
      userId: id,
    })
  )
  .handler(async ({ context, data }) => {
    await setProjectMember(
      db,
      context.actor,
      data.projectId,
      data.userId,
      data.role
    );
    return { ok: true };
  });

export const removeProjectMemberFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ projectId: id, userId: id }))
  .handler(async ({ context, data }) => {
    await removeProjectMember(db, context.actor, data.projectId, data.userId);
    return { ok: true };
  });

export const grantCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({
      credentialId: id,
      permission: z.enum(["viewer", "editor"]),
      userId: id,
    })
  )
  .handler(async ({ context, data }) => {
    await grantCredential(
      db,
      context.actor,
      data.credentialId,
      data.userId,
      data.permission
    );
    return { ok: true };
  });

export const revokeCredentialGrantFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ credentialId: id, userId: id }))
  .handler(async ({ context, data }) => {
    await revokeCredentialGrant(
      db,
      context.actor,
      data.credentialId,
      data.userId
    );
    return { ok: true };
  });

// ── audit ───────────────────────────────────────────────────────────────────
export const auditLogFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(
    z
      .object({
        before: z.number().int().optional(),
        limit: z.number().int().max(200).optional(),
        projectId: id.optional(),
      })
      .optional()
  )
  .handler(({ context, data }) => listAuditLog(db, context.actor, data));
