import { count, eq } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";

import { consumeLink, findValidLink } from "./links";
import { hashToken } from "./tokens";

export class SignupDeniedError extends Error {
  constructor(message = "Sign-up requires a valid invitation.") {
    super(message);
    this.name = "SignupDeniedError";
  }
}

export interface SignupCredentials {
  email: string;
  inviteToken?: string | null;
  setupToken?: string | null;
}

export type SignupDecision =
  | { kind: "owner" }
  | { kind: "invite"; linkId: string; role: "admin" | "member" };

export const hasUsers = async (db: Db): Promise<boolean> => {
  const [row] = await db.select({ n: count() }).from(user);
  return (row?.n ?? 0) > 0;
};

/** Compares secrets via their SHA-256 digests so timing reveals nothing about the value. */
const secretsMatch = async (a: string, b: string) =>
  (await hashToken(a)) === (await hashToken(b));

/**
 * Decides whether this signup may proceed. Nobody can self-register: the first
 * account bootstraps the owner (optionally guarded by a setup secret) and
 * everyone after needs the secret token from an admin-issued invite.
 */
export const authorizeSignup = async (
  db: Db,
  creds: SignupCredentials,
  opts: { setupSecret?: string } = {}
): Promise<SignupDecision> => {
  if (!(await hasUsers(db))) {
    if (
      opts.setupSecret &&
      !(await secretsMatch(creds.setupToken ?? "", opts.setupSecret))
    ) {
      throw new SignupDeniedError("A valid setup token is required.");
    }
    return { kind: "owner" };
  }

  if (!creds.inviteToken) {
    throw new SignupDeniedError();
  }
  const link = await findValidLink(db, {
    email: creds.email,
    token: creds.inviteToken,
    type: "invite",
  });
  if (!link) {
    throw new SignupDeniedError();
  }
  return { kind: "invite", linkId: link.id, role: link.role ?? "member" };
};

const rollback = async (db: Db, userId: string): Promise<never> => {
  await db.delete(user).where(eq(user.id, userId));
  throw new SignupDeniedError();
};

/**
 * Runs after the user row exists. Re-checks the decision atomically (guarding
 * races between concurrent signups) and deletes the user if it no longer holds.
 */
export const completeSignup = async (
  db: Db,
  created: { email: string; userId: string },
  creds: { inviteToken?: string | null }
): Promise<SignupDecision> => {
  const [row] = await db.select({ n: count() }).from(user);
  if (row?.n === 1) {
    await db
      .update(user)
      .set({ emailVerified: true, role: "owner" })
      .where(eq(user.id, created.userId));
    return { kind: "owner" };
  }

  if (!creds.inviteToken) {
    return rollback(db, created.userId);
  }
  const link = await findValidLink(db, {
    email: created.email,
    token: creds.inviteToken,
    type: "invite",
  });
  if (!(link && (await consumeLink(db, link.id)))) {
    return rollback(db, created.userId);
  }
  const role = link.role ?? "member";
  await db
    .update(user)
    .set({ emailVerified: true, role })
    .where(eq(user.id, created.userId));
  return { kind: "invite", linkId: link.id, role };
};
