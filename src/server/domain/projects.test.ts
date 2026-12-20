import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { credential, workspaceSettings } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { getProjectPermission } from "./access";
import { grantCredential } from "./access-admin";
import { createCredential } from "./credentials";
import { ForbiddenError, InvalidInputError, NotFoundError } from "./errors";
import {
  archiveProject,
  createProject,
  getProject,
  getProjectsOverview,
  listProjects,
  updateProject,
} from "./projects";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

describe("projects", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  describe(updateProject, () => {
    it("lets a manager rename and regroup a project", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const p = await makeProject(t.db, owner.id);
      await updateProject(t.db, actorOf(owner), p.id, {
        clientName: "  Acme ",
        description: "",
        name: " Site ",
      });
      await expect(
        getProject(t.db, actorOf(owner), p.id)
      ).resolves.toMatchObject({
        clientName: "Acme",
        description: null,
        name: "Site",
      });
    });

    it("refuses editors and blank names", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const editor = await makeUser(t.db);
      const p = await makeProject(t.db, owner.id);
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      await expect(
        updateProject(t.db, actorOf(editor), p.id, { name: "Mine" })
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        updateProject(t.db, actorOf(owner), p.id, { name: "  " })
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe(createProject, () => {
    it("lets admins create projects and makes them a manager member", async () => {
      const admin = await makeUser(t.db, { role: "admin" });
      const p = await createProject(t.db, actorOf(admin), {
        clientName: "Acme",
        name: "Acme website",
      });
      expect(p).toMatchObject({ clientName: "Acme", name: "Acme website" });
      await expect(
        getProjectPermission(t.db, actorOf(admin), p.id)
      ).resolves.toBe("manager");
    });

    it("forbids plain members unless the workspace allows it", async () => {
      const member = await makeUser(t.db, { role: "member" });
      await expect(
        createProject(t.db, actorOf(member), { name: "Mine" })
      ).rejects.toBeInstanceOf(ForbiddenError);

      await t.db
        .insert(workspaceSettings)
        .values({ id: 1, membersCanCreateProjects: true });
      const p = await createProject(t.db, actorOf(member), { name: "Mine" });
      await expect(
        getProjectPermission(t.db, actorOf(member), p.id)
      ).resolves.toBe("manager");
    });

    it("rejects blank names", async () => {
      const admin = await makeUser(t.db, { role: "admin" });
      await expect(
        createProject(t.db, actorOf(admin), { name: "   " })
      ).rejects.toThrow(/name/iu);
    });

    it("records an audit event", async () => {
      const admin = await makeUser(t.db, { role: "admin" });
      const p = await createProject(t.db, actorOf(admin), { name: "X" });
      const events = await t.db.query.auditLog.findMany();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        action: "project.create",
        actorId: admin.id,
        projectId: p.id,
      });
    });
  });

  describe(listProjects, () => {
    it("shows admins everything and members only what they can reach", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      const mine = await makeProject(t.db, owner.id, { name: "Mine" });
      await makeProject(t.db, owner.id, { name: "Secret" });
      await addProjectMember(t.db, mine.id, member.id, "viewer", owner.id);

      const forMember = await listProjects(t.db, actorOf(member));
      expect(forMember.map((p) => p.name)).toStrictEqual(["Mine"]);
      expect(forMember[0]?.permission).toBe("viewer");

      const forOwner = await listProjects(t.db, actorOf(owner));
      expect(forOwner.map((p) => p.name).toSorted()).toStrictEqual([
        "Mine",
        "Secret",
      ]);
    });

    it("hides archived projects unless asked", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const p = await makeProject(t.db, owner.id, { name: "Old" });
      await archiveProject(t.db, actorOf(owner), p.id, true);
      await expect(listProjects(t.db, actorOf(owner))).resolves.toHaveLength(0);
      await expect(
        listProjects(t.db, actorOf(owner), { includeArchived: true })
      ).resolves.toHaveLength(1);
    });
  });

  describe(getProjectsOverview, () => {
    it("counts credentials, but not for projects seen through a grant", async () => {
      const ring = await makeKeyRing();
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      const asOwner = actorOf(owner);
      const full = await makeProject(t.db, owner.id, { name: "Full" });
      const partial = await makeProject(t.db, owner.id, { name: "Partial" });
      await addProjectMember(t.db, full.id, member.id, "viewer", owner.id);
      const add = (projectId: string, title: string) =>
        createCredential(t.db, ring, asOwner, projectId, {
          secret: { password: "x" },
          title,
          type: "login",
        });
      await add(full.id, "A");
      await add(full.id, "B");
      const shared = await add(partial.id, "Shared");
      await add(partial.id, "Hidden");
      await t.db.update(credential).set({ needsRotation: true });
      await grantCredential(t.db, asOwner, shared.id, member.id, "viewer");

      const { projects } = await getProjectsOverview(t.db, actorOf(member));
      expect(
        projects.map((p) => [p.name, p.credentials, p.rotationDue])
      ).toStrictEqual([
        ["Full", 2, 2],
        ["Partial", null, null],
      ]);
    });

    it("names a project's members to its managers only", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const admin = await makeUser(t.db, { role: "admin" });
      const manager = await makeUser(t.db, { image: "m.png", name: "Mia" });
      const viewer = await makeUser(t.db, { name: "Vic" });
      const former = await makeUser(t.db, { name: "Fay" });
      const p = await makeProject(t.db, owner.id);
      const add = (
        userId: string,
        role: "manager" | "viewer",
        expiresAt?: Date
      ) => addProjectMember(t.db, p.id, userId, role, owner.id, expiresAt);
      await add(admin.id, "manager");
      await add(manager.id, "manager");
      await add(viewer.id, "viewer");
      await add(former.id, "viewer", new Date(Date.now() - 1000));

      const membersFor = async (u: typeof owner) => {
        const { projects } = await getProjectsOverview(t.db, actorOf(u));
        return projects[0]?.members;
      };
      const added = [
        { id: manager.id, image: "m.png", name: "Mia" },
        { id: viewer.id, image: null, name: "Vic" },
      ];
      await expect(membersFor(owner)).resolves.toStrictEqual(added);
      await expect(membersFor(manager)).resolves.toStrictEqual(added);
      await expect(membersFor(viewer)).resolves.toStrictEqual([]);
    });
  });

  describe(getProject, () => {
    it("throws NotFound for outsiders", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const outsider = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      await expect(
        getProject(t.db, actorOf(outsider), p.id)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe(archiveProject, () => {
    it("needs manager permission", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const editor = await makeUser(t.db, { role: "member" });
      const p = await makeProject(t.db, owner.id);
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      await expect(
        archiveProject(t.db, actorOf(editor), p.id, true)
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});
