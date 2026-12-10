import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import type { z } from "zod";

import type { Db } from "@/db/client";
import {
  credential,
  credentialGrant,
  credentialVersion,
  shareLink,
} from "@/db/schema";
import type { AttachmentMeta } from "@/db/schema";
import {
  base64Bytes,
  credentialInputSchema,
  credentialPatchSchema,
  importBatchSchema,
  secretPayloadSchema,
} from "@/lib/credential-types";
import type {
  CredentialInput,
  CredentialPatch,
  SecretPayload,
} from "@/lib/credential-types";
import { decryptSecret, encryptSecret } from "@/server/crypto";
import type { EncryptedBlob, KeyRing } from "@/server/crypto";
import { parseTotpSecret, totp } from "@/server/totp";

import {
  assertCredentialPermission,
  assertProjectPermission,
  getProjectPermission,
  strongest,
  unexpired,
} from "./access";
import type { Permission } from "./access";
import { auditInsert } from "./audit";
import { InvalidInputError, NotFoundError } from "./errors";
import type { Actor } from "./members";

export const MAX_VERSIONS = 20;

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

const parseOrThrow = <T>(
  result:
    | { data: T; success: true }
    | { error: { issues: { message: string }[] }; success: false }
): T => {
  if (!result.success) {
    throw new InvalidInputError(result.error.issues[0]?.message);
  }
  return result.data;
};

const metaColumns = {
  attachments: credential.attachments,
  createdAt: credential.createdAt,
  createdBy: credential.createdBy,
  id: credential.id,
  needsRotation: credential.needsRotation,
  projectId: credential.projectId,
  rotateBy: credential.rotateBy,
  tags: credential.tags,
  title: credential.title,
  type: credential.type,
  updatedAt: credential.updatedAt,
  updatedBy: credential.updatedBy,
  url: credential.url,
  username: credential.username,
};

const attachmentMeta = (secret: SecretPayload): AttachmentMeta[] =>
  (secret.attachments ?? []).map((a) => ({
    mime: a.mime,
    name: a.name,
    size: base64Bytes(a.data),
  }));

const blobOf = (row: {
  ciphertext: string;
  dekIv: string;
  iv: string;
  kekVersion: number;
  wrappedDek: string;
}): EncryptedBlob => ({
  ciphertext: row.ciphertext,
  dekIv: row.dekIv,
  iv: row.iv,
  kekVersion: row.kekVersion,
  wrappedDek: row.wrappedDek,
});

const loadRow = async (db: Db, credentialId: string) => {
  const [row] = await db
    .select()
    .from(credential)
    .where(eq(credential.id, credentialId))
    .limit(1);
  if (!row) {
    throw new NotFoundError("Credential not found.");
  }
  return row;
};

/** A new row for a validated input, with its secret sealed. */
export const newRow = async (
  ring: KeyRing,
  actor: Actor,
  projectId: string,
  input: z.output<typeof credentialInputSchema>
) => {
  const id = crypto.randomUUID();
  const blob = await encryptSecret(ring, JSON.stringify(input.secret), id);
  return {
    attachments: attachmentMeta(input.secret),
    createdBy: actor.id,
    id,
    projectId,
    rotateBy: input.rotateBy ?? null,
    tags: input.tags,
    title: input.title,
    type: input.type,
    updatedBy: actor.id,
    url: input.url || null,
    username: input.username || null,
    ...blob,
  };
};

/** Which secret fields differ, by name only: the history never shows values. */
const changedSecretFields = (
  before: SecretPayload,
  after: SecretPayload
): string[] => {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .filter(
      (k) =>
        JSON.stringify(before[k as keyof SecretPayload]) !==
        JSON.stringify(after[k as keyof SecretPayload])
    )
    .toSorted();
};

export const createCredential = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  projectId: string,
  rawInput: CredentialInput
): Promise<{ id: string }> => {
  await assertProjectPermission(db, actor, projectId, "editor");
  const input = parseOrThrow(credentialInputSchema.safeParse(rawInput));
  const row = await newRow(ring, actor, projectId, input);
  await db.batch([
    db.insert(credential).values(row),
    auditInsert(db, {
      action: "credential.create",
      actorId: actor.id,
      projectId,
      targetId: row.id,
      targetType: "credential",
    }),
  ]);
  return { id: row.id };
};

/** Creates a batch of credentials, all or none, under one audit entry. */
export const importCredentials = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  projectId: string,
  rawInputs: CredentialInput[]
): Promise<{ count: number }> => {
  await assertProjectPermission(db, actor, projectId, "editor");
  const inputs = parseOrThrow(importBatchSchema.safeParse(rawInputs));
  const rows = await Promise.all(
    inputs.map((input) => newRow(ring, actor, projectId, input))
  );
  await db.batch([
    auditInsert(db, {
      action: "credential.import",
      actorId: actor.id,
      meta: { count: rows.length },
      projectId,
      targetId: projectId,
      targetType: "project",
    }),
    ...rows.map((row) => db.insert(credential).values(row)),
  ]);
  return { count: rows.length };
};

/** Metadata for the credentials in a project that this actor may see. */
export const listCredentials = async (
  db: Db,
  actor: Actor,
  projectId: string
) => {
  const [projectPermission, grants] = await Promise.all([
    getProjectPermission(db, actor, projectId),
    db
      .select({
        credentialId: credentialGrant.credentialId,
        permission: credentialGrant.permission,
      })
      .from(credentialGrant)
      .innerJoin(credential, eq(credential.id, credentialGrant.credentialId))
      .where(
        and(
          eq(credential.projectId, projectId),
          eq(credentialGrant.userId, actor.id),
          unexpired(credentialGrant.expiresAt)
        )
      ),
  ]);
  if (!projectPermission && grants.length === 0) {
    throw new NotFoundError("Project not found.");
  }
  const grantById = new Map(grants.map((g) => [g.credentialId, g.permission]));

  const rows = await db
    .select(metaColumns)
    .from(credential)
    .where(
      projectPermission
        ? eq(credential.projectId, projectId)
        : inArray(credential.id, [...grantById.keys()])
    )
    .orderBy(credential.title);
  return rows.map((row) => ({
    ...row,
    permission: strongest(
      projectPermission,
      grantById.get(row.id) ?? null
    ) as Permission,
  }));
};

export const getCredential = async (
  db: Db,
  actor: Actor,
  credentialId: string
) => {
  const permission = await assertCredentialPermission(
    db,
    actor,
    credentialId,
    "viewer"
  );
  const [row] = await db
    .select(metaColumns)
    .from(credential)
    .where(eq(credential.id, credentialId));
  return { ...row, permission };
};

/** Decrypts a credential. The audit row is written first, so no audit means no secret. */
export const revealCredential = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  credentialId: string,
  meta: RequestMeta = {}
): Promise<SecretPayload> => {
  await assertCredentialPermission(db, actor, credentialId, "viewer");
  const row = await loadRow(db, credentialId);
  await auditInsert(db, {
    action: "credential.reveal",
    actorId: actor.id,
    ip: meta.ip,
    projectId: row.projectId,
    targetId: credentialId,
    targetType: "credential",
    userAgent: meta.userAgent,
  });
  const json = await decryptSecret(ring, blobOf(row), credentialId);
  return parseOrThrow(secretPayloadSchema.safeParse(JSON.parse(json)));
};

export const downloadAttachment = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  credentialId: string,
  index: number,
  meta: RequestMeta = {}
) => {
  await assertCredentialPermission(db, actor, credentialId, "viewer");
  const row = await loadRow(db, credentialId);
  const json = await decryptSecret(ring, blobOf(row), credentialId);
  const secret = parseOrThrow(secretPayloadSchema.safeParse(JSON.parse(json)));
  const file = secret.attachments?.[index];
  if (!file) {
    throw new NotFoundError("Attachment not found.");
  }
  await auditInsert(db, {
    action: "credential.download",
    actorId: actor.id,
    ip: meta.ip,
    meta: { file: file.name },
    projectId: row.projectId,
    targetId: credentialId,
    targetType: "credential",
    userAgent: meta.userAgent,
  });
  return file;
};

/** The TOTP secret never leaves the server; only the current code does. */
export const getTotpCode = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  credentialId: string,
  meta: RequestMeta = {}
) => {
  await assertCredentialPermission(db, actor, credentialId, "viewer");
  const row = await loadRow(db, credentialId);
  const json = await decryptSecret(ring, blobOf(row), credentialId);
  const secret = parseOrThrow(secretPayloadSchema.safeParse(JSON.parse(json)));
  if (!secret.totpSecret) {
    throw new InvalidInputError("This credential has no authenticator secret.");
  }
  const parsed = parseTotpSecret(secret.totpSecret);
  const period = parsed.period ?? 30;
  const now = Date.now();
  const code = await totp(parsed.secret, {
    digits: parsed.digits,
    period,
    timestamp: now,
  });
  await auditInsert(db, {
    action: "credential.totp",
    actorId: actor.id,
    ip: meta.ip,
    projectId: row.projectId,
    targetId: credentialId,
    targetType: "credential",
    userAgent: meta.userAgent,
  });
  return { code, remaining: period - (Math.floor(now / 1000) % period) };
};

const pruneVersions = (db: Db, credentialId: string) =>
  db
    .delete(credentialVersion)
    .where(
      and(
        eq(credentialVersion.credentialId, credentialId),
        notInArray(
          credentialVersion.id,
          db
            .select({ id: credentialVersion.id })
            .from(credentialVersion)
            .where(eq(credentialVersion.credentialId, credentialId))
            .orderBy(desc(credentialVersion.id))
            .limit(MAX_VERSIONS)
        )
      )
    );

/** The values someone could have copied and reused, blanks and absences alike. */
const mainValues = (s: SecretPayload) =>
  JSON.stringify(
    [s.password, s.apiKey, s.privateKey, s.env].map((v) => v || null)
  );

/** Rotating means replacing those; a credential with none is rotated by any change. */
const rotates = (before: SecretPayload, after: SecretPayload) =>
  mainValues(before) === mainValues({}) ||
  mainValues(before) !== mainValues(after);

export const updateCredential = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  credentialId: string,
  rawPatch: CredentialPatch,
  { restoring = false } = {}
): Promise<void> => {
  await assertCredentialPermission(db, actor, credentialId, "editor");
  const patch = parseOrThrow(credentialPatchSchema.safeParse(rawPatch));
  const row = await loadRow(db, credentialId);

  // Forms send the whole secret back on every save, so compare before acting on it.
  const before = patch.secret
    ? parseOrThrow(
        secretPayloadSchema.safeParse(
          JSON.parse(await decryptSecret(ring, blobOf(row), credentialId))
        )
      )
    : null;
  const secret =
    JSON.stringify(patch.secret) === JSON.stringify(before)
      ? undefined
      : patch.secret;

  const changed = Object.keys(patch).filter(
    (k) =>
      patch[k as keyof typeof patch] !== undefined && (k !== "secret" || secret)
  );
  const statements = [];

  const set: Partial<typeof credential.$inferInsert> = { updatedBy: actor.id };
  if (patch.title !== undefined) {
    set.title = patch.title;
  }
  if (patch.type !== undefined) {
    set.type = patch.type;
  }
  if (patch.url !== undefined) {
    set.url = patch.url || null;
  }
  if (patch.username !== undefined) {
    set.username = patch.username || null;
  }
  if (patch.tags !== undefined) {
    set.tags = patch.tags;
  }
  if (patch.rotateBy !== undefined) {
    set.rotateBy = patch.rotateBy;
  }

  if (before && secret) {
    statements.push(
      db.insert(credentialVersion).values({
        changedFields: changedSecretFields(before, secret),
        credentialId,
        editedBy: actor.id,
        ...blobOf(row),
      })
    );
    Object.assign(
      set,
      await encryptSecret(ring, JSON.stringify(secret), credentialId),
      { attachments: attachmentMeta(secret) }
    );
    // Putting an old value back is the opposite of rotating it.
    if (!restoring && rotates(before, secret)) {
      set.needsRotation = false;
    }
  }
  statements.push(
    db.update(credential).set(set).where(eq(credential.id, credentialId))
  );
  if (secret) {
    statements.push(pruneVersions(db, credentialId));
  }
  statements.push(
    auditInsert(db, {
      action: "credential.update",
      actorId: actor.id,
      meta: { fields: changed },
      projectId: row.projectId,
      targetId: credentialId,
      targetType: "credential",
    })
  );
  await db.batch(
    statements as [(typeof statements)[number], ...typeof statements]
  );
};

/** Previous secret versions: who and when only, never the content. */
export const listVersions = async (
  db: Db,
  actor: Actor,
  credentialId: string
) => {
  await assertCredentialPermission(db, actor, credentialId, "editor");
  return db
    .select({
      changedFields: credentialVersion.changedFields,
      createdAt: credentialVersion.createdAt,
      editedBy: credentialVersion.editedBy,
      id: credentialVersion.id,
    })
    .from(credentialVersion)
    .where(eq(credentialVersion.credentialId, credentialId))
    .orderBy(desc(credentialVersion.id));
};

/**
 * Decrypts one earlier version, to look before restoring. Audited as a reveal
 * of the credential, so it counts in the blast radius like any other.
 */
export const revealVersion = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  versionId: number,
  meta: RequestMeta = {}
): Promise<SecretPayload> => {
  const [version] = await db
    .select()
    .from(credentialVersion)
    .where(eq(credentialVersion.id, versionId))
    .limit(1);
  if (!version) {
    throw new NotFoundError("Version not found.");
  }
  await assertCredentialPermission(db, actor, version.credentialId, "editor");
  const row = await loadRow(db, version.credentialId);
  await auditInsert(db, {
    action: "credential.reveal",
    actorId: actor.id,
    ip: meta.ip,
    meta: { version: versionId },
    projectId: row.projectId,
    targetId: version.credentialId,
    targetType: "credential",
    userAgent: meta.userAgent,
  });
  const json = await decryptSecret(ring, blobOf(version), version.credentialId);
  return parseOrThrow(secretPayloadSchema.safeParse(JSON.parse(json)));
};

export const restoreVersion = async (
  db: Db,
  ring: KeyRing,
  actor: Actor,
  versionId: number
): Promise<void> => {
  const [version] = await db
    .select()
    .from(credentialVersion)
    .where(eq(credentialVersion.id, versionId))
    .limit(1);
  if (!version) {
    throw new NotFoundError("Version not found.");
  }
  const json = await decryptSecret(ring, blobOf(version), version.credentialId);
  const secret = parseOrThrow(secretPayloadSchema.safeParse(JSON.parse(json)));
  await updateCredential(
    db,
    ring,
    actor,
    version.credentialId,
    { secret },
    { restoring: true }
  );
  const row = await loadRow(db, version.credentialId);
  await auditInsert(db, {
    action: "credential.restore",
    actorId: actor.id,
    meta: { version: versionId },
    projectId: row.projectId,
    targetId: version.credentialId,
    targetType: "credential",
  });
};

export const deleteCredential = async (
  db: Db,
  actor: Actor,
  credentialId: string
): Promise<void> => {
  const row = await loadRow(db, credentialId);
  await assertProjectPermission(db, actor, row.projectId, "manager");
  await db.batch([
    db
      .delete(credentialVersion)
      .where(eq(credentialVersion.credentialId, credentialId)),
    db
      .delete(credentialGrant)
      .where(eq(credentialGrant.credentialId, credentialId)),
    // A deleted credential must not stay reachable through an old share link.
    db.delete(shareLink).where(eq(shareLink.credentialId, credentialId)),
    db.delete(credential).where(eq(credential.id, credentialId)),
    auditInsert(db, {
      action: "credential.delete",
      actorId: actor.id,
      meta: { title: row.title },
      projectId: row.projectId,
      targetId: credentialId,
      targetType: "credential",
    }),
  ]);
};
