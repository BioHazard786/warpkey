import { eq } from "drizzle-orm";

import { account, passkey, user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { authLink, project, projectMember } from "@/db/schema";
import { generateToken, hashToken } from "@/server/domain/tokens";

export const makeUser = async (
  db: Db,
  overrides: Partial<typeof user.$inferInsert> = {}
) => {
  const id = overrides.id ?? crypto.randomUUID();
  await db.insert(user).values({
    email: `${id}@example.com`,
    emailVerified: true,
    id,
    name: "Test User",
    role: "member",
    ...overrides,
  });
  const [row] = await db.select().from(user).where(eq(user.id, id));
  return row;
};

/** Adds a sign-in method: "credential" is email+password, anything else is an OAuth provider. */
export const makeAccount = async (
  db: Db,
  userId: string,
  providerId: string
) => {
  await db.insert(account).values({
    accountId: `${providerId}-${userId}`,
    id: crypto.randomUUID(),
    providerId,
    updatedAt: new Date(),
    userId,
  });
};

export const makePasskey = async (db: Db, userId: string, name = "Key") => {
  const id = crypto.randomUUID();
  await db.insert(passkey).values({
    backedUp: false,
    counter: 0,
    createdAt: new Date(),
    credentialID: id,
    deviceType: "singleDevice",
    id,
    name,
    publicKey: "public-key",
    userId,
  });
};

interface LinkOptions {
  createdBy: string;
  email: string;
  expiresInMs?: number;
  role?: "admin" | "member";
  type?: "invite" | "reset";
  used?: boolean;
  userId?: string;
}

/** Inserts a link row and returns the raw (unhashed) token. */
export const makeLink = async (db: Db, o: LinkOptions) => {
  const token = generateToken();
  await db.insert(authLink).values({
    createdBy: o.createdBy,
    email: o.email.toLowerCase(),
    expiresAt: new Date(Date.now() + (o.expiresInMs ?? 60_000)),
    id: crypto.randomUUID(),
    role: o.role ?? "member",
    tokenHash: await hashToken(token),
    type: o.type ?? "invite",
    usedAt: o.used ? new Date() : null,
    userId: o.userId,
  });
  return token;
};

export const makeProject = async (
  db: Db,
  createdBy: string,
  overrides: Partial<typeof project.$inferInsert> = {}
) => {
  const id = overrides.id ?? crypto.randomUUID();
  await db
    .insert(project)
    .values({ createdBy, id, name: `Project ${id.slice(0, 6)}`, ...overrides });
  const [row] = await db.select().from(project).where(eq(project.id, id));
  return row;
};

export const addProjectMember = (
  db: Db,
  projectId: string,
  userId: string,
  role: "manager" | "editor" | "viewer",
  grantedBy: string,
  expiresAt: Date | null = null
) =>
  db
    .insert(projectMember)
    .values({ expiresAt, grantedBy, projectId, role, userId });
