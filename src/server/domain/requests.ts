import { and, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { credential, secretRequest } from "@/db/schema";
import {
  CREDENTIAL_TYPES,
  credentialInputSchema,
} from "@/lib/credential-types";
import type { CredentialType } from "@/lib/credential-types";
import { asRole } from "@/lib/roles";
import type { KeyRing } from "@/server/crypto";

import {
  assertProjectPermission,
  atLeast,
  getProjectPermission,
} from "./access";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import { newRow } from "./credentials";
import { InvalidLinkError, NotFoundError } from "./errors";
import { getSettings } from "./projects";
import { generateToken, hashToken } from "./tokens";

export const MIN_REQUEST_TTL_MS = 60 * 60_000;
export const MAX_REQUEST_TTL_MS = 7 * 24 * 60 * 60_000;

export const createRequestSchema = z.object({
  note: z.string().trim().max(500).optional(),
  projectId: z.string().min(1),
  title: z.string().trim().max(120).optional(),
  ttlMs: z.number().int().min(MIN_REQUEST_TTL_MS).max(MAX_REQUEST_TTL_MS),
  type: z.enum(CREDENTIAL_TYPES).optional(),
});

/** What a client may send: no tags or rotation dates, those are the team's call. */
export const requestAnswerSchema = credentialInputSchema.pick({
  secret: true,
  title: true,
  type: true,
  url: true,
  username: true,
});

interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

/** Needs editor access to the project: the same bar as adding a credential. */
export const createSecretRequest = async (
  db: Db,
  actor: Actor,
  rawInput: z.input<typeof createRequestSchema>
): Promise<{ expiresAt: Date; id: string; token: string }> => {
  const input = createRequestSchema.parse(rawInput);
  await assertProjectPermission(db, actor, input.projectId, "editor");
  const id = crypto.randomUUID();
  const token = generateToken();
  const expiresAt = new Date(Date.now() + input.ttlMs);
  await db.batch([
    db.insert(secretRequest).values({
      createdBy: actor.id,
      expiresAt,
      id,
      note: input.note || null,
      projectId: input.projectId,
      title: input.title || null,
      tokenHash: await hashToken(token),
      type: input.type ?? null,
    }),
    auditInsert(db, {
      action: "request.create",
      actorId: actor.id,
      projectId: input.projectId,
      targetId: id,
      targetType: "request",
    }),
  ]);
  return { expiresAt, id, token };
};

const live = (now: Date) =>
  and(isNull(secretRequest.usedAt), gt(secretRequest.expiresAt, now));

/** Requests still waiting for an answer. */
export const listSecretRequests = async (
  db: Db,
  actor: Actor,
  projectId: string
) => {
  await assertProjectPermission(db, actor, projectId, "editor");
  return db
    .select({
      createdAt: secretRequest.createdAt,
      expiresAt: secretRequest.expiresAt,
      id: secretRequest.id,
      requestedBy: user.name,
      title: secretRequest.title,
      type: secretRequest.type,
    })
    .from(secretRequest)
    .innerJoin(user, eq(user.id, secretRequest.createdBy))
    .where(and(eq(secretRequest.projectId, projectId), live(new Date())))
    .orderBy(secretRequest.createdAt);
};

export const revokeSecretRequest = async (
  db: Db,
  actor: Actor,
  id: string
): Promise<void> => {
  const [row] = await db
    .select({ projectId: secretRequest.projectId })
    .from(secretRequest)
    .where(eq(secretRequest.id, id))
    .limit(1);
  if (!row) {
    throw new NotFoundError("Request not found.");
  }
  await assertProjectPermission(db, actor, row.projectId, "editor");
  await db.batch([
    db.delete(secretRequest).where(eq(secretRequest.id, id)),
    auditInsert(db, {
      action: "request.revoke",
      actorId: actor.id,
      projectId: row.projectId,
      targetId: id,
      targetType: "request",
    }),
  ]);
};

/**
 * The requester's current access, as if they were acting now: a request made by
 * someone since removed from the project (or offboarded) is dead.
 */
const requesterCanWrite = async (db: Db, userId: string, projectId: string) => {
  const [row] = await db
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) {
    return false;
  }
  const actor = { id: userId, role: asRole(row.role) };
  return atLeast(await getProjectPermission(db, actor, projectId), "editor");
};

/**
 * Public. What the client sees before answering: never the project's name,
 * which is the agency's internal label.
 */
export const getSecretRequest = async (
  db: Db,
  token: string,
  now = new Date()
): Promise<{
  note: string | null;
  requestedBy: string;
  title: string | null;
  type: CredentialType | null;
  workspace: string;
}> => {
  const [row] = await db
    .select({
      createdBy: secretRequest.createdBy,
      note: secretRequest.note,
      projectId: secretRequest.projectId,
      requestedBy: user.name,
      title: secretRequest.title,
      type: secretRequest.type,
    })
    .from(secretRequest)
    .innerJoin(user, eq(user.id, secretRequest.createdBy))
    .where(and(eq(secretRequest.tokenHash, await hashToken(token)), live(now)))
    .limit(1);
  if (!(row && (await requesterCanWrite(db, row.createdBy, row.projectId)))) {
    throw new InvalidLinkError();
  }
  const settings = await getSettings(db);
  return {
    note: row.note,
    requestedBy: row.requestedBy,
    title: row.title,
    type: row.type,
    workspace: settings.name,
  };
};

/**
 * Public. Stores the client's answer as a new credential, attributed to whoever
 * asked. One atomic UPDATE claims the link, so it can't be answered twice.
 */
export const fulfilSecretRequest = async (
  db: Db,
  ring: KeyRing,
  token: string,
  rawInput: unknown,
  meta: RequestMeta = {},
  now = new Date()
): Promise<void> => {
  // Validated before claiming, so a typo doesn't burn the link.
  const answer = requestAnswerSchema.parse(rawInput);
  const [claimed] = await db
    .update(secretRequest)
    .set({ usedAt: now })
    .where(and(eq(secretRequest.tokenHash, await hashToken(token)), live(now)))
    .returning();
  if (!claimed) {
    throw new InvalidLinkError();
  }
  try {
    if (!(await requesterCanWrite(db, claimed.createdBy, claimed.projectId))) {
      throw new InvalidLinkError();
    }
    const row = await newRow(
      ring,
      { id: claimed.createdBy, role: "member" },
      claimed.projectId,
      { ...answer, tags: ["from client"] }
    );
    await db.batch([
      db.insert(credential).values(row),
      auditInsert(db, {
        action: "request.fulfilled",
        actorId: null,
        ip: meta.ip,
        meta: { requestId: claimed.id },
        projectId: claimed.projectId,
        targetId: row.id,
        targetType: "credential",
        userAgent: meta.userAgent,
      }),
    ]);
  } catch (error) {
    // Hand the link back unless it's dead anyway, so a server hiccup doesn't cost the client.
    if (!(error instanceof InvalidLinkError)) {
      await db
        .update(secretRequest)
        .set({ usedAt: null })
        .where(eq(secretRequest.id, claimed.id));
    }
    throw error;
  }
};

/** For the cron: answered and expired requests serve no purpose. */
export const purgeSecretRequests = async (db: Db, now = new Date()) => {
  const rows = await db
    .delete(secretRequest)
    .where(
      or(lt(secretRequest.expiresAt, now), isNotNull(secretRequest.usedAt))
    )
    .returning({ id: secretRequest.id });
  return rows.length;
};
