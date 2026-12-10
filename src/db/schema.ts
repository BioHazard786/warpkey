import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import { CREDENTIAL_TYPES } from "@/lib/credential-types";

import { user } from "./auth-schema";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date()),
};

/** Single-row workspace configuration (id is always 1). */
export const workspaceSettings = sqliteTable("workspace_settings", {
  id: integer("id").primaryKey().default(1),
  membersCanCreateProjects: integer("members_can_create_projects", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  name: text("name").notNull().default("Warpkey"),
  requireStrongAuth: integer("require_strong_auth", { mode: "boolean" })
    .notNull()
    .default(false),
  ...timestamps,
});

/** One-time invite / password-reset links. Only the SHA-256 of the token is stored. */
export const authLink = sqliteTable(
  "auth_link",
  {
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey(),
    role: text("role", { enum: ["admin", "member"] }),
    tokenHash: text("token_hash").notNull().unique(),
    type: text("type", { enum: ["invite", "reset"] }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("auth_link_email_idx").on(t.email)]
);

/**
 * One-time link to a secret the browser encrypted itself. The key lives only in
 * the URL fragment, so the server holds ciphertext it cannot read.
 * credentialId/projectId are for the audit trail only (no FKs, rows are short-lived).
 * With a PIN, the key also needs the PIN, and the server only checks a proof of it.
 */
export const shareLink = sqliteTable(
  "share_link",
  {
    ciphertext: text("ciphertext").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Null for a whole-project handover. */
    credentialId: text("credential_id"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey(),
    iv: text("iv").notNull(),
    kind: text("kind", { enum: ["credential", "project"] })
      .notNull()
      .default("credential"),
    maxViews: integer("max_views").notNull(),
    /** Wrong PIN guesses so far; the link is deleted at the limit. */
    pinFailures: integer("pin_failures").notNull().default(0),
    /** SHA-256 of the browser's PIN proof. Null when the link has no PIN. */
    pinProofHash: text("pin_proof_hash"),
    pinSalt: text("pin_salt"),
    projectId: text("project_id").notNull(),
    views: integer("views").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index("share_link_expires_idx").on(t.expiresAt)]
);

export type AuditMeta = Record<
  string,
  string | number | boolean | null | string[]
>;

export interface AttachmentMeta {
  mime: string;
  name: string;
  size: number;
}

export const project = sqliteTable("project", {
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  clientName: text("client_name"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  description: text("description"),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ...timestamps,
});

export const projectMember = sqliteTable(
  "project_member",
  {
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    /** Access ends by itself after this; null means until revoked. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    grantedBy: text("granted_by")
      .notNull()
      .references(() => user.id),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["manager", "editor", "viewer"] }).notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_member_user_idx").on(t.userId),
  ]
);

/**
 * Searchable metadata is plaintext; everything secret lives in the envelope-
 * encrypted blob (ciphertext + iv + wrappedDek + dekIv + kekVersion).
 */
export const credential = sqliteTable(
  "credential",
  {
    attachments: text("attachments", { mode: "json" })
      .$type<AttachmentMeta[]>()
      .notNull()
      .default(sql`'[]'`),
    ciphertext: text("ciphertext").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    dekIv: text("dek_iv").notNull(),
    id: text("id").primaryKey(),
    iv: text("iv").notNull(),
    kekVersion: integer("kek_version").notNull(),
    needsRotation: integer("needs_rotation", { mode: "boolean" })
      .notNull()
      .default(false),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    rotateBy: integer("rotate_by", { mode: "timestamp_ms" }),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    title: text("title").notNull(),
    type: text("type", { enum: CREDENTIAL_TYPES }).notNull(),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => user.id),
    url: text("url"),
    username: text("username"),
    wrappedDek: text("wrapped_dek").notNull(),
    ...timestamps,
  },
  (t) => [index("credential_project_idx").on(t.projectId)]
);

export const credentialGrant = sqliteTable(
  "credential_grant",
  {
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    credentialId: text("credential_id")
      .notNull()
      .references(() => credential.id, { onDelete: "cascade" }),
    /** Access ends by itself after this; null means until revoked. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    grantedBy: text("granted_by")
      .notNull()
      .references(() => user.id),
    permission: text("permission", { enum: ["viewer", "editor"] }).notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.credentialId, t.userId] }),
    index("credential_grant_user_idx").on(t.userId),
  ]
);

/** Encrypted snapshot of a credential's previous secret payload. */
export const credentialVersion = sqliteTable(
  "credential_version",
  {
    /** Secret field names that the edit replacing this version changed; null on older rows. */
    changedFields: text("changed_fields", { mode: "json" }).$type<string[]>(),
    ciphertext: text("ciphertext").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    credentialId: text("credential_id")
      .notNull()
      .references(() => credential.id, { onDelete: "cascade" }),
    dekIv: text("dek_iv").notNull(),
    editedBy: text("edited_by")
      .notNull()
      .references(() => user.id),
    id: integer("id").primaryKey({ autoIncrement: true }),
    iv: text("iv").notNull(),
    kekVersion: integer("kek_version").notNull(),
    wrappedDek: text("wrapped_dek").notNull(),
  },
  (t) => [index("credential_version_credential_idx").on(t.credentialId)]
);

/** Append-only. No FK on projectId/targetId so history survives deletions. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    action: text("action").notNull(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    id: integer("id").primaryKey({ autoIncrement: true }),
    ip: text("ip"),
    meta: text("meta", { mode: "json" }).$type<AuditMeta>(),
    projectId: text("project_id"),
    targetId: text("target_id"),
    targetType: text("target_type").notNull(),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("audit_log_project_idx").on(t.projectId),
    index("audit_log_created_idx").on(t.createdAt),
  ]
);

/**
 * A one-time link a client opens to send a secret straight into a project.
 * Only the SHA-256 of the token is stored: the link writes into the vault.
 */
export const secretRequest = sqliteTable(
  "secret_request",
  {
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey(),
    /** Shown to the client: what is being asked for and why. */
    note: text("note"),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    title: text("title"),
    tokenHash: text("token_hash").notNull().unique(),
    type: text("type", { enum: CREDENTIAL_TYPES }),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("secret_request_project_idx").on(t.projectId)]
);
