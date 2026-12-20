import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeProject, makeUser } from "@/test/factories";

import { listAuditLog, recordEvent } from "./audit";
import { ForbiddenError } from "./errors";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

describe("audit log", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  it("lists newest first, admin-only, with actor names", async () => {
    const owner = await makeUser(t.db, {
      image: "https://lh3.googleusercontent.com/a/olga",
      name: "Olga",
      role: "owner",
    });
    const member = await makeUser(t.db, { role: "member" });
    await recordEvent(t.db, {
      action: "credential.reveal",
      actorId: owner.id,
      targetId: "c1",
      targetType: "credential",
    });
    await recordEvent(t.db, {
      action: "credential.update",
      actorId: owner.id,
      targetId: "c1",
      targetType: "credential",
    });
    const rows = await listAuditLog(t.db, actorOf(owner));
    expect(rows.map((r) => r.action)).toStrictEqual([
      "credential.update",
      "credential.reveal",
    ]);
    expect(rows[0]).toMatchObject({
      actorImage: "https://lh3.googleusercontent.com/a/olga",
      actorName: "Olga",
    });
    await expect(listAuditLog(t.db, actorOf(member))).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });

  it("filters by project and paginates with a limit", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const a = await makeProject(t.db, owner.id);
    const b = await makeProject(t.db, owner.id);
    for (const projectId of [a.id, a.id, b.id]) {
      // eslint-disable-next-line no-await-in-loop
      await recordEvent(t.db, {
        action: "credential.reveal",
        actorId: owner.id,
        projectId,
        targetId: "c",
        targetType: "credential",
      });
    }
    await expect(
      listAuditLog(t.db, actorOf(owner), { projectId: a.id })
    ).resolves.toHaveLength(2);
    await expect(
      listAuditLog(t.db, actorOf(owner), { limit: 1 })
    ).resolves.toHaveLength(1);
  });

  it("never stores secret-looking metadata keys", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await expect(
      recordEvent(t.db, {
        action: "credential.update",
        actorId: owner.id,
        meta: { password: "hunter2" },
        targetId: "c",
        targetType: "credential",
      })
    ).rejects.toThrow(/secret/iu);
  });
});
