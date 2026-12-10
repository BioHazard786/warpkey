import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { deviceCode } from "@/db/auth-schema";
import {
  auditLog,
  authLink,
  credential,
  credentialGrant,
  projectMember,
} from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import {
  addProjectMember,
  makeLink,
  makeProject,
  makeUser,
} from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { createCredential } from "./credentials";
import { runMaintenance } from "./maintenance";

/** A sign-in code row that expires at the given time. */
const signInCode = (id: string, expiresAt: Date) => ({
  deviceCode: id,
  expiresAt,
  id,
  status: "pending",
  userCode: id,
});

describe(runMaintenance, () => {
  let t: TestDb;
  let ring: KeyRing;
  beforeAll(async () => {
    t = await createTestDb();
    ring = await makeKeyRing();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  it("purges expired links but keeps live ones", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await makeLink(t.db, {
      createdBy: owner.id,
      email: "old@x.com",
      expiresInMs: -86_400_000,
    });
    await makeLink(t.db, { createdBy: owner.id, email: "live@x.com" });
    const result = await runMaintenance(t.db);
    expect(result.linksPurged).toBe(1);
    const remaining = await t.db.select().from(authLink);
    expect(remaining.map((l) => l.email)).toStrictEqual(["live@x.com"]);
  });

  it("drops abandoned sign-in codes once they expire", async () => {
    await t.db
      .insert(deviceCode)
      .values([
        signInCode("old", new Date(Date.now() - 1000)),
        signInCode("live", new Date(Date.now() + 60_000)),
      ]);
    await runMaintenance(t.db);
    const rows = await t.db.select().from(deviceCode);
    expect(rows.map((r) => r.id)).toStrictEqual(["live"]);
  });

  it("flags credentials whose rotate-by date has passed, once", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const p = await makeProject(t.db, owner.id);
    const actor = { id: owner.id, role: "owner" as const };
    const mk = (title: string, rotateBy: Date | null) =>
      createCredential(t.db, ring, actor, p.id, {
        rotateBy,
        secret: { password: "x" },
        title,
        type: "login",
      });
    const due = await mk("due", new Date(Date.now() - 1000));
    const later = await mk("later", new Date(Date.now() + 86_400_000));
    const never = await mk("never", null);

    const first = await runMaintenance(t.db);
    expect(first.credentialsFlagged).toBe(1);
    const rows = await t.db.select().from(credential);
    const byId = new Map(rows.map((r) => [r.id, r.needsRotation]));
    expect(byId.get(due.id)).toBeTruthy();
    expect(byId.get(later.id)).toBeFalsy();
    expect(byId.get(never.id)).toBeFalsy();

    const second = await runMaintenance(t.db);
    expect(second.credentialsFlagged).toBe(0);
  });

  it("removes ended time-bound access and records each removal", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const m = await makeUser(t.db, { role: "member" });
    const p = await makeProject(t.db, owner.id);
    const other = await makeProject(t.db, owner.id);
    const past = new Date(Date.now() - 1000);
    await addProjectMember(t.db, p.id, m.id, "viewer", owner.id, past);
    await addProjectMember(t.db, other.id, m.id, "viewer", owner.id);
    const { id } = await createCredential(
      t.db,
      ring,
      { id: owner.id, role: "owner" },
      other.id,
      { secret: { password: "x" }, title: "c", type: "login" }
    );
    await t.db.insert(credentialGrant).values({
      credentialId: id,
      expiresAt: past,
      grantedBy: owner.id,
      permission: "viewer",
      userId: m.id,
    });

    const result = await runMaintenance(t.db);
    expect(result.accessExpired).toBe(2);
    const members = await t.db.select().from(projectMember);
    expect(members.map((r) => r.projectId)).toStrictEqual([other.id]);
    await expect(t.db.select().from(credentialGrant)).resolves.toHaveLength(0);
    const events = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "access.expired"));
    expect(
      events.map((e) => [e.targetType, e.projectId]).toSorted()
    ).toStrictEqual([
      ["credential", other.id],
      ["project", p.id],
    ]);
  });

  it("is safe to run on an empty database", async () => {
    await expect(runMaintenance(t.db)).resolves.toStrictEqual({
      accessExpired: 0,
      credentialsFlagged: 0,
      linksPurged: 0,
      requestsPurged: 0,
      sharesPurged: 0,
    });
  });

  it("leaves rotation flags alone for credentials without a date", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const p = await makeProject(t.db, owner.id);
    const { id } = await createCredential(
      t.db,
      ring,
      { id: owner.id, role: "owner" },
      p.id,
      { secret: { password: "x" }, title: "c", type: "login" }
    );
    await t.db
      .update(credential)
      .set({ needsRotation: true })
      .where(eq(credential.id, id));
    await runMaintenance(t.db);
    const [row] = await t.db.select().from(credential);
    expect(row.needsRotation).toBeTruthy();
  });
});
