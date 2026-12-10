import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { credential, credentialGrant } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";

import {
  assertProjectPermission,
  getCredentialPermission,
  getProjectPermission,
} from "./access";
import { ForbiddenError, NotFoundError } from "./errors";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

describe("access model", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const insertCredential = async (projectId: string, createdBy: string) => {
    const id = crypto.randomUUID();
    await t.db.insert(credential).values({
      ciphertext: "x",
      createdBy,
      dekIv: "x",
      id,
      iv: "x",
      kekVersion: 1,
      projectId,
      title: "Cred",
      type: "login",
      updatedBy: createdBy,
      wrappedDek: "x",
    });
    return id;
  };

  describe(getProjectPermission, () => {
    it("treats the owner and admins as managers of every project", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const admin = await makeUser(t.db, { role: "admin" });
      const p = await makeProject(t.db, owner.id);
      await expect(
        getProjectPermission(t.db, actorOf(owner), p.id)
      ).resolves.toBe("manager");
      await expect(
        getProjectPermission(t.db, actorOf(admin), p.id)
      ).resolves.toBe("manager");
    });

    it("gives members no access by default", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      await expect(
        getProjectPermission(t.db, actorOf(m), p.id)
      ).resolves.toBeNull();
    });

    it.each(["viewer", "editor", "manager"] as const)(
      "maps the %s project role to the same permission",
      async (role) => {
        const owner = await makeUser(t.db, { role: "owner" });
        const m = await makeUser(t.db, { role: "member" });
        const p = await makeProject(t.db, owner.id);
        await addProjectMember(t.db, p.id, m.id, role, owner.id);
        await expect(
          getProjectPermission(t.db, actorOf(m), p.id)
        ).resolves.toBe(role);
      }
    );

    it("ends time-bound membership at its expiry, before any cleanup runs", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const live = await makeProject(t.db, owner.id);
      const ended = await makeProject(t.db, owner.id);
      const soon = new Date(Date.now() + 60_000);
      await addProjectMember(t.db, live.id, m.id, "editor", owner.id, soon);
      await addProjectMember(
        t.db,
        ended.id,
        m.id,
        "editor",
        owner.id,
        new Date(Date.now() - 1000)
      );
      await expect(
        getProjectPermission(t.db, actorOf(m), live.id)
      ).resolves.toBe("editor");
      await expect(
        getProjectPermission(t.db, actorOf(m), ended.id)
      ).resolves.toBeNull();
    });

    it("denies a banned user even when they are a project member", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { banned: true, role: "member" });
      const p = await makeProject(t.db, owner.id);
      await addProjectMember(t.db, p.id, m.id, "manager", owner.id);
      await expect(
        getProjectPermission(t.db, actorOf(m), p.id)
      ).resolves.toBeNull();
    });
  });

  describe(getCredentialPermission, () => {
    it("ignores a direct grant once it has expired", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      const c = await insertCredential(p.id, owner.id);
      await t.db.insert(credentialGrant).values({
        credentialId: c,
        expiresAt: new Date(Date.now() - 1000),
        grantedBy: owner.id,
        permission: "viewer",
        userId: m.id,
      });
      await expect(
        getCredentialPermission(t.db, actorOf(m), c)
      ).resolves.toBeNull();
    });

    it("inherits the project role", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      const c = await insertCredential(p.id, owner.id);
      await addProjectMember(t.db, p.id, m.id, "editor", owner.id);
      await expect(getCredentialPermission(t.db, actorOf(m), c)).resolves.toBe(
        "editor"
      );
    });

    it("a direct grant covers only that credential, not its siblings or the project", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      const granted = await insertCredential(p.id, owner.id);
      const sibling = await insertCredential(p.id, owner.id);
      await t.db.insert(credentialGrant).values({
        credentialId: granted,
        grantedBy: owner.id,
        permission: "viewer",
        userId: m.id,
      });
      await expect(
        getCredentialPermission(t.db, actorOf(m), granted)
      ).resolves.toBe("viewer");
      await expect(
        getCredentialPermission(t.db, actorOf(m), sibling)
      ).resolves.toBeNull();
      await expect(
        getProjectPermission(t.db, actorOf(m), p.id)
      ).resolves.toBeNull();
    });

    it("takes the stronger of project role and grant", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const m = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      const c = await insertCredential(p.id, owner.id);
      await addProjectMember(t.db, p.id, m.id, "viewer", owner.id);
      await t.db.insert(credentialGrant).values({
        credentialId: c,
        grantedBy: owner.id,
        permission: "editor",
        userId: m.id,
      });
      await expect(getCredentialPermission(t.db, actorOf(m), c)).resolves.toBe(
        "editor"
      );
    });

    it("returns null for a credential that does not exist", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      await expect(
        getCredentialPermission(t.db, actorOf(owner), "nope")
      ).resolves.toBeNull();
    });
  });

  describe(assertProjectPermission, () => {
    it("hides existence from outsiders (NotFound) but says Forbidden to insiders", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const outsider = await makeUser(t.db, { role: "member" });
      const viewer = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      await expect(
        assertProjectPermission(t.db, actorOf(outsider), p.id, "viewer")
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        assertProjectPermission(t.db, actorOf(viewer), p.id, "editor")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        assertProjectPermission(t.db, actorOf(viewer), p.id, "viewer")
      ).resolves.toBe("viewer");
    });
  });
});
