import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditLog, credentialGrant, projectMember } from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { getCredentialPermission, getProjectPermission } from "./access";
import {
  grantCredential,
  listAssignableUsers,
  listProjectAccess,
  removeProjectMember,
  revokeCredentialGrant,
  setProjectMember,
} from "./access-admin";
import { createCredential } from "./credentials";
import { ForbiddenError, InvalidInputError, NotFoundError } from "./errors";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

describe("access administration", () => {
  let t: TestDb;
  let ring: KeyRing;
  beforeAll(async () => {
    t = await createTestDb();
    ring = await makeKeyRing();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const setup = async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const manager = await makeUser(t.db, { role: "member" });
    const member = await makeUser(t.db, { role: "member" });
    const p = await makeProject(t.db, owner.id);
    await addProjectMember(t.db, p.id, manager.id, "manager", owner.id);
    const { id: credId } = await createCredential(
      t.db,
      ring,
      actorOf(owner),
      p.id,
      { secret: { password: "x" }, title: "Cred", type: "login" }
    );
    return { credId, manager, member, owner, p };
  };

  describe(setProjectMember, () => {
    it("lets a project manager assign and change roles, with an audit trail", async () => {
      const { manager, member, p } = await setup();
      await setProjectMember(t.db, actorOf(manager), p.id, member.id, "viewer");
      await expect(
        getProjectPermission(t.db, actorOf(member), p.id)
      ).resolves.toBe("viewer");
      await setProjectMember(t.db, actorOf(manager), p.id, member.id, "editor");
      await expect(
        getProjectPermission(t.db, actorOf(member), p.id)
      ).resolves.toBe("editor");
      const events = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "access.project.set"));
      expect(events).toHaveLength(2);
      expect(events[1]?.meta).toStrictEqual({
        role: "editor",
        userId: member.id,
      });
    });

    it("stores an end date and refuses one in the past", async () => {
      const { manager, member, p } = await setup();
      const soon = new Date(Date.now() + 3_600_000);
      await setProjectMember(
        t.db,
        actorOf(manager),
        p.id,
        member.id,
        "viewer",
        soon
      );
      const access = await listProjectAccess(t.db, actorOf(manager), p.id);
      expect(
        access.members.find((m) => m.userId === member.id)?.expiresAt
      ).toStrictEqual(soon);
      await expect(
        setProjectMember(
          t.db,
          actorOf(manager),
          p.id,
          member.id,
          "viewer",
          new Date(Date.now() - 1000)
        )
      ).rejects.toThrow(InvalidInputError);
    });

    it("forbids editors and outsiders", async () => {
      const { member, owner, p } = await setup();
      const editor = await makeUser(t.db, { role: "member" });
      const outsider = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      await expect(
        setProjectMember(t.db, actorOf(editor), p.id, member.id, "viewer")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        setProjectMember(t.db, actorOf(outsider), p.id, member.id, "viewer")
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("rejects unknown, banned, and already-all-powerful users", async () => {
      const { manager, owner, p } = await setup();
      const banned = await makeUser(t.db, { banned: true, role: "member" });
      await expect(
        setProjectMember(t.db, actorOf(manager), p.id, "ghost", "viewer")
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        setProjectMember(t.db, actorOf(manager), p.id, banned.id, "viewer")
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        setProjectMember(t.db, actorOf(manager), p.id, owner.id, "viewer")
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe(removeProjectMember, () => {
    it("removes the role but keeps a separate direct credential grant intact", async () => {
      const { credId, manager, member, owner, p } = await setup();
      await addProjectMember(t.db, p.id, member.id, "viewer", owner.id);
      await grantCredential(
        t.db,
        actorOf(manager),
        credId,
        member.id,
        "viewer"
      );
      await removeProjectMember(t.db, actorOf(manager), p.id, member.id);
      await expect(
        getProjectPermission(t.db, actorOf(member), p.id)
      ).resolves.toBeNull();
      await expect(
        getCredentialPermission(t.db, actorOf(member), credId)
      ).resolves.toBe("viewer");
    });
  });

  describe(grantCredential, () => {
    it("grants and revokes a single credential, audited", async () => {
      const { credId, manager, member } = await setup();
      await grantCredential(
        t.db,
        actorOf(manager),
        credId,
        member.id,
        "editor"
      );
      await expect(
        getCredentialPermission(t.db, actorOf(member), credId)
      ).resolves.toBe("editor");
      await revokeCredentialGrant(t.db, actorOf(manager), credId, member.id);
      await expect(
        getCredentialPermission(t.db, actorOf(member), credId)
      ).resolves.toBeNull();
      const events = await t.db.select().from(auditLog);
      const actions = events.map((e) => e.action);
      expect(actions).toContain("access.credential.grant");
      expect(actions).toContain("access.credential.revoke");
    });

    it("cannot be done by someone who only holds an editor grant", async () => {
      const { credId, member } = await setup();
      const grantee = await makeUser(t.db, { role: "member" });
      await t.db.insert(credentialGrant).values({
        credentialId: credId,
        grantedBy: member.id,
        permission: "editor",
        userId: grantee.id,
      });
      await expect(
        grantCredential(t.db, actorOf(grantee), credId, member.id, "viewer")
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe(listProjectAccess, () => {
    it("shows members and grants to managers only", async () => {
      const { credId, manager, member, owner, p } = await setup();
      await grantCredential(t.db, actorOf(owner), credId, member.id, "viewer");
      const access = await listProjectAccess(t.db, actorOf(manager), p.id);
      expect(access.members.map((m) => m.userId)).toContain(manager.id);
      expect(access.grants).toHaveLength(1);
      expect(access.grants[0]).toMatchObject({
        credentialTitle: "Cred",
        permission: "viewer",
        userId: member.id,
      });
      await expect(
        listProjectAccess(t.db, actorOf(member), p.id)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe(listAssignableUsers, () => {
    it("lists active users for admins and project managers, not for others", async () => {
      const { manager, member, owner } = await setup();
      await makeUser(t.db, { banned: true, role: "member" });
      const forManager = await listAssignableUsers(t.db, actorOf(manager));
      expect(forManager).toHaveLength(3);
      expect(Object.keys(forManager[0] ?? {}).toSorted()).toStrictEqual([
        "email",
        "id",
        "name",
        "role",
      ]);
      const forOwner = await listAssignableUsers(t.db, actorOf(owner));
      expect(forOwner.length).toBeGreaterThan(0);
      await expect(
        listAssignableUsers(t.db, actorOf(member))
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("keeps projectMember rows consistent after removal", async () => {
    const { manager, member, p } = await setup();
    await setProjectMember(t.db, actorOf(manager), p.id, member.id, "viewer");
    await removeProjectMember(t.db, actorOf(manager), p.id, member.id);
    await expect(
      t.db
        .select()
        .from(projectMember)
        .where(and(eq(projectMember.userId, member.id)))
    ).resolves.toHaveLength(0);
  });

  describe("protected members", () => {
    it("never lets anyone remove an owner or admin from a project", async () => {
      const { manager, owner, p } = await setup();
      const admin = await makeUser(t.db, { role: "admin" });
      await addProjectMember(t.db, p.id, owner.id, "manager", owner.id);
      await expect(
        removeProjectMember(t.db, actorOf(admin), p.id, owner.id)
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        removeProjectMember(t.db, actorOf(manager), p.id, owner.id)
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        t.db
          .select()
          .from(projectMember)
          .where(eq(projectMember.userId, owner.id))
      ).resolves.toHaveLength(1);
    });

    it("keeps the project creator as a manager", async () => {
      const { manager, owner } = await setup();
      const creator = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, creator.id);
      await addProjectMember(t.db, p.id, creator.id, "manager", owner.id);
      await addProjectMember(t.db, p.id, manager.id, "manager", creator.id);
      await expect(
        removeProjectMember(t.db, actorOf(manager), p.id, creator.id)
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        setProjectMember(t.db, actorOf(manager), p.id, creator.id, "viewer")
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        getProjectPermission(t.db, actorOf(creator), p.id)
      ).resolves.toBe("manager");
    });

    it("does not list owners or admins as project members", async () => {
      const { manager, owner, p } = await setup();
      await addProjectMember(t.db, p.id, owner.id, "manager", owner.id);
      const access = await listProjectAccess(t.db, actorOf(manager), p.id);
      expect(access.members.map((m) => m.userId)).not.toContain(owner.id);
      expect(access.createdBy).toBe(owner.id);
    });
  });
});
