import { eq } from "drizzle-orm";

import { passkey, user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { workspaceSettings } from "@/db/schema";

import { ForbiddenError } from "./errors";
import { signInMethods } from "./members";

/** Whether this person has enrolled a passkey or an authenticator app. */
export const hasStrongAuth = async (
  db: Db,
  userId: string
): Promise<boolean> => {
  const [row] = await db
    .select({ passkeyId: passkey.id, twoFactor: user.twoFactorEnabled })
    .from(user)
    .leftJoin(passkey, eq(passkey.userId, user.id))
    .where(eq(user.id, userId))
    .limit(1);
  return Boolean(row?.twoFactor || row?.passkeyId);
};

/** The workspace demands strong sign-in and this person hasn't set it up. */
export const needsStrongAuth = async (
  db: Db,
  userId: string
): Promise<boolean> => {
  const [settings] = await db
    .select({ required: workspaceSettings.requireStrongAuth })
    .from(workspaceSettings)
    .limit(1);
  return Boolean(settings?.required) && !(await hasStrongAuth(db, userId));
};

export const assertStrongAuth = async (
  db: Db,
  userId: string
): Promise<void> => {
  if (await needsStrongAuth(db, userId)) {
    throw new ForbiddenError(
      "Add a passkey or two-factor authentication to continue."
    );
  }
};

/** What the Settings page shows someone about their own sign-in. */
export const getSecurity = async (db: Db, userId: string) => {
  const [methods, passkeys, required, [row]] = await Promise.all([
    signInMethods(db, userId),
    db
      .select({
        createdAt: passkey.createdAt,
        id: passkey.id,
        name: passkey.name,
      })
      .from(passkey)
      .where(eq(passkey.userId, userId)),
    needsStrongAuth(db, userId),
    db
      .select({ twoFactorEnabled: user.twoFactorEnabled })
      .from(user)
      .where(eq(user.id, userId)),
  ]);
  return {
    hasPassword: methods.includes("password"),
    passkeys,
    required,
    twoFactorEnabled: Boolean(row?.twoFactorEnabled),
  };
};
