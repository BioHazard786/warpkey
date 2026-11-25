import { and, eq, gt, isNull } from "drizzle-orm";

import { session, user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { authLink } from "@/db/schema";
import { asRole, outranks } from "@/lib/roles";
import { methodLabel } from "@/lib/sign-in-methods";

import { requireRole } from "./actor";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import {
  ConflictError,
  ForbiddenError,
  InvalidInputError,
  InvalidLinkError,
  NotFoundError,
} from "./errors";
import { consumeLink, findValidLink } from "./links";
import { findUser, signInMethods } from "./members";
import { generateToken, hashToken } from "./tokens";

const HOUR = 3_600_000;
export const INVITE_TTL_MS = 72 * HOUR;
export const RESET_TTL_MS = HOUR;
export const MIN_PASSWORD_LENGTH = 10;

const normalize = (email: string) => email.trim().toLowerCase();

export const createInvite = async (
  db: Db,
  actor: Actor,
  input: { email: string; role: "admin" | "member" }
) => {
  requireRole(actor, "admin");
  if (input.role === "admin" && actor.role !== "owner") {
    throw new ForbiddenError("Only the owner can invite admins.");
  }
  const email = normalize(input.email);
  const [existing] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (existing) {
    throw new ConflictError("That email already has an account.");
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const id = crypto.randomUUID();
  await db.batch([
    db
      .delete(authLink)
      .where(
        and(
          eq(authLink.email, email),
          eq(authLink.type, "invite"),
          isNull(authLink.usedAt)
        )
      ),
    db.insert(authLink).values({
      createdBy: actor.id,
      email,
      expiresAt,
      id,
      role: input.role,
      tokenHash: await hashToken(token),
      type: "invite",
    }),
    auditInsert(db, {
      action: "member.invite",
      actorId: actor.id,
      meta: { email, role: input.role },
      targetId: id,
      targetType: "link",
    }),
  ]);
  return { expiresAt, id, token };
};

export const getInviteInfo = async (db: Db, token: string) => {
  const link = await findValidLink(db, { token, type: "invite" });
  return link ? { email: link.email, role: link.role ?? "member" } : null;
};

export const createResetLink = async (
  db: Db,
  actor: Actor,
  targetId: string
) => {
  requireRole(actor, "admin");
  const target = await findUser(db, targetId);
  if (!outranks(actor.role, asRole(target.role))) {
    throw new ForbiddenError();
  }
  // OAuth-only members have no password; a reset link would just confuse them.
  const methods = await signInMethods(db, targetId);
  if (methods.length > 0 && !methods.includes("password")) {
    const names = methods.map(methodLabel).join(" and ");
    throw new InvalidInputError(
      `${target.name} signs in with ${names}, so there's no password to reset.`
    );
  }
  const token = generateToken();
  const expiresAt = new Date(Date.now() + RESET_TTL_MS);
  const id = crypto.randomUUID();
  await db.batch([
    db
      .delete(authLink)
      .where(
        and(
          eq(authLink.userId, targetId),
          eq(authLink.type, "reset"),
          isNull(authLink.usedAt)
        )
      ),
    db.insert(authLink).values({
      createdBy: actor.id,
      email: target.email,
      expiresAt,
      id,
      tokenHash: await hashToken(token),
      type: "reset",
      userId: targetId,
    }),
    auditInsert(db, {
      action: "member.reset_link",
      actorId: actor.id,
      targetId,
      targetType: "user",
    }),
  ]);
  return { expiresAt, id, token };
};

export const getResetInfo = async (db: Db, token: string) => {
  const link = await findValidLink(db, { token, type: "reset" });
  if (!link?.userId) {
    return null;
  }
  const [target] = await db
    .select({ email: user.email, name: user.name })
    .from(user)
    .where(eq(user.id, link.userId))
    .limit(1);
  return target ?? null;
};

interface ResetDeps {
  setPassword: (userId: string, password: string) => Promise<void>;
}

export const acceptReset = async (
  db: Db,
  token: string,
  password: string,
  deps: ResetDeps
): Promise<void> => {
  const link = await findValidLink(db, { token, type: "reset" });
  if (!link?.userId) {
    throw new InvalidLinkError();
  }
  // Validate before burning the link so a typo doesn't waste it.
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new InvalidInputError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }
  if (!(await consumeLink(db, link.id))) {
    throw new InvalidLinkError();
  }
  await deps.setPassword(link.userId, password);
  await db.delete(session).where(eq(session.userId, link.userId));
};

export const revokeLink = async (
  db: Db,
  actor: Actor,
  linkId: string
): Promise<void> => {
  requireRole(actor, "admin");
  const [link] = await db
    .select()
    .from(authLink)
    .where(eq(authLink.id, linkId))
    .limit(1);
  if (!link) {
    throw new NotFoundError("Link not found.");
  }
  // Mirror who could have created it: only the owner issues admin invites,
  // and resets are for people the actor outranks.
  if (link.type === "invite" && link.role === "admin") {
    requireRole(actor, "owner");
  }
  if (link.type === "reset" && link.userId) {
    const target = await findUser(db, link.userId);
    if (!outranks(actor.role, asRole(target.role))) {
      throw new ForbiddenError();
    }
  }
  await db.batch([
    db.delete(authLink).where(eq(authLink.id, linkId)),
    auditInsert(db, {
      action: "member.link_revoke",
      actorId: actor.id,
      targetId: linkId,
      targetType: "link",
    }),
  ]);
};

export const listPendingLinks = async (db: Db, actor: Actor) => {
  requireRole(actor, "admin");
  const rows = await db
    .select({
      createdAt: authLink.createdAt,
      email: authLink.email,
      expiresAt: authLink.expiresAt,
      id: authLink.id,
      role: authLink.role,
      type: authLink.type,
    })
    .from(authLink)
    .where(and(isNull(authLink.usedAt), gt(authLink.expiresAt, new Date())))
    .orderBy(authLink.createdAt);
  return rows;
};
