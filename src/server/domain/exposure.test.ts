import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditLog, credential, credentialVersion } from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { createCredential, deleteCredential } from "./credentials";
import { ForbiddenError } from "./errors";
import { flagExposed, getBlastRadius } from "./exposure";

const HOUR = 3_600_000;

describe("blast radius", () => {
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
    const dev = await makeUser(t.db, { role: "member" });
    const p = await makeProject(t.db, owner.id);
    const admin = { id: owner.id, role: "owner" as const };
    const make = async (title: string) => {
      const { id } = await createCredential(t.db, ring, admin, p.id, {
        secret: { password: "x" },
        title,
        type: "login",
      });
      // Created well in the past, so reveals and rotations below order cleanly.
      await t.db
        .update(credential)
        .set({ createdAt: new Date(Date.now() - 10 * HOUR) })
        .where(eq(credential.id, id));
      return id;
    };
    const reveal = (credentialId: string, hoursAgo: number) =>
      t.db.insert(auditLog).values({
        action: "credential.reveal",
        actorId: dev.id,
        createdAt: new Date(Date.now() - hoursAgo * HOUR),
        projectId: p.id,
        targetId: credentialId,
        targetType: "credential",
      });
    const rotate = (
      credentialId: string,
      hoursAgo: number,
      changedFields: string[] | null = null
    ) =>
      t.db.insert(credentialVersion).values({
        changedFields,
        ciphertext: "x",
        createdAt: new Date(Date.now() - hoursAgo * HOUR),
        credentialId,
        dekIv: "x",
        editedBy: owner.id,
        iv: "x",
        kekVersion: 1,
        wrappedDek: "x",
      });
    return { admin, dev, make, owner, p, reveal, rotate };
  };

  it("separates secrets changed since the reveal from those still exposed", async () => {
    const { admin, dev, make, reveal, rotate } = await setup();
    const rotated = await make("Rotated");
    const exposed = await make("Exposed");
    const untouched = await make("Never revealed");
    await reveal(rotated, 5);
    await rotate(rotated, 2);
    await reveal(exposed, 5);
    await rotate(exposed, 6);
    await reveal(exposed, 1);

    const report = await getBlastRadius(t.db, admin, dev.id);
    expect(report.map((c) => [c.id, c.exposed])).toStrictEqual([
      [exposed, true],
      [rotated, false],
    ]);
    expect(report.some((c) => c.id === untouched)).toBeFalsy();
  });

  it("keeps a credential exposed when only its notes changed since", async () => {
    const { admin, dev, make, reveal, rotate } = await setup();
    const notesOnly = await make("Notes edited");
    const rotated = await make("Password changed");
    await reveal(notesOnly, 5);
    await rotate(notesOnly, 2, ["notes", "fields"]);
    await reveal(rotated, 5);
    await rotate(rotated, 2, ["notes", "password"]);

    const report = await getBlastRadius(t.db, admin, dev.id);
    expect(
      Object.fromEntries(report.map((c) => [c.id, c.exposed]))
    ).toStrictEqual({ [notesOnly]: true, [rotated]: false });
  });

  it("leaves out deleted credentials", async () => {
    const { admin, dev, make, reveal } = await setup();
    const gone = await make("Gone");
    await reveal(gone, 1);
    await deleteCredential(t.db, admin, gone);
    await expect(getBlastRadius(t.db, admin, dev.id)).resolves.toHaveLength(0);
  });

  it("lets a project manager see only their project, and nobody else see it at all", async () => {
    const { dev, make, owner, p, reveal } = await setup();
    const manager = await makeUser(t.db, { role: "member" });
    await addProjectMember(t.db, p.id, manager.id, "manager", owner.id);
    const other = await makeProject(t.db, owner.id);
    const { id: elsewhere } = await createCredential(
      t.db,
      ring,
      { id: owner.id, role: "owner" },
      other.id,
      { secret: { password: "x" }, title: "Elsewhere", type: "login" }
    );
    const here = await make("Here");
    await reveal(here, 1);
    await reveal(elsewhere, 1);
    const asManager = { id: manager.id, role: "member" as const };

    const scoped = await getBlastRadius(t.db, asManager, dev.id, p.id);
    expect(scoped.map((c) => c.id)).toStrictEqual([here]);
    await expect(getBlastRadius(t.db, asManager, dev.id)).rejects.toThrow(
      ForbiddenError
    );
  });

  it("flags only exposed credentials, once, with an audit entry", async () => {
    const { admin, dev, make, reveal, rotate } = await setup();
    const exposed = await make("Exposed");
    const rotated = await make("Rotated");
    await reveal(exposed, 1);
    await reveal(rotated, 5);
    await rotate(rotated, 2);

    await expect(flagExposed(t.db, admin, dev.id)).resolves.toStrictEqual({
      flagged: 1,
    });
    await expect(flagExposed(t.db, admin, dev.id)).resolves.toStrictEqual({
      flagged: 0,
    });
    const rows = await t.db.select().from(credential);
    expect(
      Object.fromEntries(rows.map((r) => [r.id, r.needsRotation]))
    ).toStrictEqual({ [exposed]: true, [rotated]: false });
    const events = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "member.exposure_flag"));
    expect(events).toHaveLength(1);
  });
});
