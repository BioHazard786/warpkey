import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { user } from "@/db/auth-schema";
import { workspaceSettings } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeAccount, makePasskey, makeUser } from "@/test/factories";

import { ForbiddenError } from "./errors";
import { assertStrongAuth, getSecurity, needsStrongAuth } from "./strong-auth";

describe("strong sign-in policy", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const requireIt = () =>
    t.db.insert(workspaceSettings).values({ id: 1, requireStrongAuth: true });

  it("asks nothing of anyone while the setting is off", async () => {
    const member = await makeUser(t.db);
    await expect(needsStrongAuth(t.db, member.id)).resolves.toBeFalsy();
  });

  it("blocks someone with neither a passkey nor two-factor", async () => {
    const member = await makeUser(t.db);
    await requireIt();
    await expect(needsStrongAuth(t.db, member.id)).resolves.toBeTruthy();
    await expect(assertStrongAuth(t.db, member.id)).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });

  it("is satisfied by two-factor", async () => {
    const member = await makeUser(t.db);
    await requireIt();
    await t.db
      .update(user)
      .set({ twoFactorEnabled: true })
      .where(eq(user.id, member.id));
    await expect(needsStrongAuth(t.db, member.id)).resolves.toBeFalsy();
  });

  it("is satisfied by a passkey, but only your own", async () => {
    const member = await makeUser(t.db);
    const other = await makeUser(t.db);
    await requireIt();
    await makePasskey(t.db, member.id);
    await expect(needsStrongAuth(t.db, member.id)).resolves.toBeFalsy();
    await expect(needsStrongAuth(t.db, other.id)).resolves.toBeTruthy();
  });

  it("reports a person's own sign-in security", async () => {
    const member = await makeUser(t.db);
    await makeAccount(t.db, member.id, "github");
    await makePasskey(t.db, member.id, "Laptop");
    const security = await getSecurity(t.db, member.id);
    expect(security).toMatchObject({
      hasPassword: false,
      required: false,
      twoFactorEnabled: false,
    });
    expect(security.passkeys.map((p) => p.name)).toStrictEqual(["Laptop"]);
    expect(Object.keys(security.passkeys[0] ?? {}).toSorted()).toStrictEqual([
      "createdAt",
      "id",
      "name",
    ]);
  });
});
