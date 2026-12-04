import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { session, user } from "@/db/auth-schema";
import {
  auditLog,
  credential,
  credentialGrant,
  projectMember,
} from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import {
  addProjectMember,
  makeAccount,
  makeProject,
  makeUser,
} from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { createCredential, revealCredential } from "./credentials";
import { ForbiddenError, NotFoundError } from "./errors";
import {
  changeRole,
  listMembers,
  offboardMember,
  requireRole,
} from "./members";

type Role = "owner" | "admin" | "member";
const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: u.role as Role,
});

const addSession = (db: TestDb["db"], userId: string) =>
  db.insert(session).values({
    expiresAt: new Date(Date.now() + 3_600_000),
    id: crypto.randomUUID(),
    token: crypto.randomUUID(),
    updatedAt: new Date(),
    userId,
  });

const seed = async (db: TestDb["db"]) => {
  const ring = await makeKeyRing();
  const owner = await makeUser(db, { role: "owner" });
  const leaver = await makeUser(db, { role: "member" });
  const p = await makeProject(db, owner.id);
  await addProjectMember(db, p.id, leaver.id, "viewer", owner.id);
  const seen = await createCredential(db, ring, actorOf(owner), p.id, {
    secret: { password: "a" },
    title: "Seen",
    type: "login",
  });
  const unseen = await createCredential(db, ring, actorOf(owner), p.id, {
    secret: { password: "b" },
    title: "Unseen",
    type: "login",
  });
  await db.insert(credentialGrant).values({
    credentialId: unseen.id,
    grantedBy: owner.id,
    permission: "viewer",
    userId: leaver.id,
  });
  await revealCredential(db, ring, actorOf(leaver), seen.id);
  return { leaver, owner, p, seen, unseen };
};

describe("member management", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  describe(requireRole, () => {
    it("passes when the actor meets the minimum and throws otherwise", () => {
      expect(() =>
        requireRole({ id: "1", role: "admin" }, "admin")
      ).not.toThrow();
      expect(() =>
        requireRole({ id: "1", role: "owner" }, "admin")
      ).not.toThrow();
      expect(() => requireRole({ id: "1", role: "member" }, "admin")).toThrow(
        ForbiddenError
      );
    });
  });

  describe(listMembers, () => {
    it("is admin-only and never exposes secrets", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      const list = await listMembers(t.db, actorOf(owner));
      expect(list.map((m) => m.id).toSorted()).toStrictEqual(
        [owner.id, member.id].toSorted()
      );
      expect(Object.keys(list[0]).toSorted()).toStrictEqual(
        [
          "banned",
          "createdAt",
          "email",
          "id",
          "image",
          "methods",
          "name",
          "role",
        ].toSorted()
      );
      await expect(listMembers(t.db, actorOf(member))).rejects.toBeInstanceOf(
        ForbiddenError
      );
    });
  });

  describe("sign-in methods", () => {
    it("lists how each member signs in, naming email+password 'password'", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const both = await makeUser(t.db, { role: "member" });
      const oauthOnly = await makeUser(t.db, { role: "member" });
      await makeAccount(t.db, both.id, "credential");
      await makeAccount(t.db, both.id, "google");
      await makeAccount(t.db, oauthOnly.id, "github");
      const list = await listMembers(t.db, actorOf(owner));
      const methodsOf = (id: string) => list.find((m) => m.id === id)?.methods;
      expect(methodsOf(both.id)).toStrictEqual(["google", "password"]);
      expect(methodsOf(oauthOnly.id)).toStrictEqual(["github"]);
      expect(methodsOf(owner.id)).toStrictEqual([]);
    });
  });

  describe(changeRole, () => {
    it("lets the owner promote a member to admin and demote back", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await changeRole(t.db, actorOf(owner), member.id, "admin");
      let [row] = await t.db.select().from(user).where(eq(user.id, member.id));
      expect(row.role).toBe("admin");
      await changeRole(t.db, actorOf(owner), member.id, "member");
      [row] = await t.db.select().from(user).where(eq(user.id, member.id));
      expect(row.role).toBe("member");
    });

    it("forbids admins from changing roles and owners from changing their own", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const admin = await makeUser(t.db, { role: "admin" });
      const member = await makeUser(t.db, { role: "member" });
      await expect(
        changeRole(t.db, actorOf(admin), member.id, "admin")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        changeRole(t.db, actorOf(owner), owner.id, "member")
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("never creates a second owner through role changes", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await expect(
        changeRole(t.db, actorOf(owner), member.id, "owner" as never)
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("throws NotFound for an unknown user", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      await expect(
        changeRole(t.db, actorOf(owner), "ghost", "admin")
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe(offboardMember, () => {
    it("bans the user and kills every session", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await addSession(t.db, member.id);
      await addSession(t.db, member.id);
      await offboardMember(t.db, actorOf(owner), member.id);
      const [row] = await t.db
        .select()
        .from(user)
        .where(eq(user.id, member.id));
      expect(row.banned).toBeTruthy();
      expect(row.banReason).toBe("Offboarded");
      await expect(t.db.select().from(session)).resolves.toHaveLength(0);
    });

    it("lets admins offboard members only, never themselves", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const admin = await makeUser(t.db, { role: "admin" });
      const member = await makeUser(t.db, { role: "member" });
      await expect(
        offboardMember(t.db, actorOf(admin), owner.id)
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        offboardMember(t.db, actorOf(admin), admin.id)
      ).rejects.toBeInstanceOf(ForbiddenError);
      await offboardMember(t.db, actorOf(admin), member.id);
    });
  });

  describe("offboarding cleanup", () => {
    it("removes all access and returns the credentials they revealed for rotation", async () => {
      const { leaver, owner, seen, unseen } = await seed(t.db);
      const result = await offboardMember(t.db, actorOf(owner), leaver.id);
      expect(result.rotationRequired.map((c) => c.id)).toStrictEqual([seen.id]);
      await expect(
        t.db
          .select()
          .from(projectMember)
          .where(eq(projectMember.userId, leaver.id))
      ).resolves.toHaveLength(0);
      await expect(
        t.db
          .select()
          .from(credentialGrant)
          .where(eq(credentialGrant.userId, leaver.id))
      ).resolves.toHaveLength(0);
      const rows = await t.db.select().from(credential);
      expect(rows.find((c) => c.id === seen.id)?.needsRotation).toBeTruthy();
      expect(rows.find((c) => c.id === unseen.id)?.needsRotation).toBeFalsy();
    });
  });

  describe("audit trail", () => {
    it("records role changes and offboarding", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await changeRole(t.db, actorOf(owner), member.id, "admin");
      await offboardMember(t.db, actorOf(owner), member.id);
      const events = await t.db.select().from(auditLog);
      const actions = events.map((e) => e.action);
      expect(actions).toStrictEqual(["member.role_change", "member.offboard"]);
    });
  });
});
