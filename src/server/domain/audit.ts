import { and, desc, eq, lt } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { auditLog } from "@/db/schema";
import type { AuditMeta } from "@/db/schema";

import { requireRole } from "./actor";
import type { Actor } from "./actor";

export interface AuditEntry {
  action: string;
  actorId: string | null;
  ip?: string | null;
  meta?: AuditMeta;
  projectId?: string | null;
  targetId?: string | null;
  targetType: string;
  userAgent?: string | null;
}

const SECRET_KEY =
  /pass|secret|token|apikey|api_key|private|credential_value/iu;

/**
 * Returns the insert (un-awaited) so callers can put it in the same `db.batch`
 * as the change it records. Refuses metadata that looks like it holds secrets.
 */
export const auditInsert = (db: Db, entry: AuditEntry) => {
  for (const key of Object.keys(entry.meta ?? {})) {
    if (SECRET_KEY.test(key)) {
      throw new Error(`Audit metadata key "${key}" looks like a secret.`);
    }
  }
  return db.insert(auditLog).values({
    action: entry.action,
    actorId: entry.actorId,
    ip: entry.ip ?? null,
    meta: entry.meta ?? null,
    projectId: entry.projectId ?? null,
    targetId: entry.targetId ?? null,
    targetType: entry.targetType,
    userAgent: entry.userAgent ?? null,
  });
};

export const recordEvent = async (db: Db, entry: AuditEntry): Promise<void> => {
  await auditInsert(db, entry);
};

interface ListOptions {
  /** Only events with id lower than this (cursor pagination, newest first). */
  before?: number;
  limit?: number;
  projectId?: string;
}

export const listAuditLog = async (
  db: Db,
  actor: Actor,
  { before, limit = 50, projectId }: ListOptions = {}
) => {
  requireRole(actor, "admin");
  const filters = [
    projectId ? eq(auditLog.projectId, projectId) : undefined,
    before ? lt(auditLog.id, before) : undefined,
  ].filter((f) => f !== undefined);
  const rows = await db
    .select({
      action: auditLog.action,
      actorId: auditLog.actorId,
      actorImage: user.image,
      actorName: user.name,
      createdAt: auditLog.createdAt,
      id: auditLog.id,
      ip: auditLog.ip,
      meta: auditLog.meta,
      projectId: auditLog.projectId,
      targetId: auditLog.targetId,
      targetType: auditLog.targetType,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(...filters))
    .orderBy(desc(auditLog.id))
    .limit(Math.min(limit, 200));
  return rows;
};
