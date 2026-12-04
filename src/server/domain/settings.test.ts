import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditLog } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makePasskey, makeUser } from "@/test/factories";

import { ForbiddenError, InvalidInputError } from "./errors";
import { createProject, getSettings } from "./projects";
import { updateSettings } from "./settings";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

describe(updateSettings, () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  it("defaults to members not being able to create projects", async () => {
    const settings = await getSettings(t.db);
    expect(settings.membersCanCreateProjects).toBeFalsy();
  });

  it("lets only the owner change settings, and audits it", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const admin = await makeUser(t.db, { role: "admin" });
    await expect(
      updateSettings(t.db, actorOf(admin), { membersCanCreateProjects: true })
    ).rejects.toBeInstanceOf(ForbiddenError);

    await updateSettings(t.db, actorOf(owner), {
      membersCanCreateProjects: true,
    });
    const settings = await getSettings(t.db);
    expect(settings.membersCanCreateProjects).toBeTruthy();
    const events = await t.db.select().from(auditLog);
    expect(events.map((e) => e.action)).toStrictEqual(["settings.update"]);
  });

  it("can be toggled back, and project creation follows it", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const member = await makeUser(t.db, { role: "member" });
    await updateSettings(t.db, actorOf(owner), {
      membersCanCreateProjects: true,
    });
    await createProject(t.db, actorOf(member), { name: "Allowed" });
    await updateSettings(t.db, actorOf(owner), {
      membersCanCreateProjects: false,
    });
    await expect(
      createProject(t.db, actorOf(member), { name: "Denied" })
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("will not let the owner require strong sign-in before having it", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await expect(
      updateSettings(t.db, actorOf(owner), { requireStrongAuth: true })
    ).rejects.toBeInstanceOf(InvalidInputError);

    await makePasskey(t.db, owner.id);
    await updateSettings(t.db, actorOf(owner), { requireStrongAuth: true });
    const settings = await getSettings(t.db);
    expect(settings.requireStrongAuth).toBeTruthy();
  });

  it("changes one setting without resetting the other", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await makePasskey(t.db, owner.id);
    await updateSettings(t.db, actorOf(owner), {
      membersCanCreateProjects: true,
    });
    await updateSettings(t.db, actorOf(owner), { requireStrongAuth: true });
    const settings = await getSettings(t.db);
    expect(settings).toMatchObject({
      membersCanCreateProjects: true,
      requireStrongAuth: true,
    });
  });
});
