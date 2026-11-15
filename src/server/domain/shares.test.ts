import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditLog, shareLink } from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { createCredential, deleteCredential } from "./credentials";
import { runMaintenance } from "./maintenance";
import { offboardMember } from "./members";
import { consumeShare, createShare, MAX_SHARE_VIEWS } from "./shares";

const blob = { ciphertext: "Y2lwaGVy", iv: "aXY=" };
const TTL = 10 * 60_000;

describe("share links", () => {
  let t: TestDb;
  let ring: KeyRing;
  let owner: Awaited<ReturnType<typeof makeUser>>;
  let credentialId: string;
  let projectId: string;

  beforeAll(async () => {
    t = await createTestDb();
    ring = await makeKeyRing();
  });
  beforeEach(async () => {
    await t.reset();
    owner = await makeUser(t.db, { role: "owner" });
    const p = await makeProject(t.db, owner.id);
    projectId = p.id;
    ({ id: credentialId } = await createCredential(
      t.db,
      ring,
      { id: owner.id, role: "owner" },
      p.id,
      { secret: { password: "x" }, title: "c", type: "login" }
    ));
  });

  afterAll(() => t.dispose());

  const actor = () => ({ id: owner.id, role: owner.role as "owner" });
  const create = (overrides: Partial<Parameters<typeof createShare>[2]> = {}) =>
    createShare(t.db, actor(), {
      ...blob,
      credentialId,
      maxViews: 1,
      ttlMs: TTL,
      ...overrides,
    });

  it("returns the stored blob once, then refuses (burn after reading)", async () => {
    const { id } = await create();
    await expect(consumeShare(t.db, id)).resolves.toStrictEqual(blob);
    await expect(consumeShare(t.db, id)).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
  });

  it("deletes the row once the last view is used", async () => {
    const { id } = await create();
    await consumeShare(t.db, id);
    const rows = await t.db
      .select()
      .from(shareLink)
      .where(eq(shareLink.id, id));
    expect(rows).toHaveLength(0);
  });

  it("allows exactly maxViews views", async () => {
    const { id } = await create({ maxViews: 3 });
    await consumeShare(t.db, id);
    await consumeShare(t.db, id);
    await consumeShare(t.db, id);
    await expect(consumeShare(t.db, id)).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
  });

  it("never lets concurrent requests exceed maxViews", async () => {
    const { id } = await create({ maxViews: 2 });
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => consumeShare(t.db, id))
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
  });

  it("rejects expired and unknown links with the same error", async () => {
    const { id } = await create({ ttlMs: TTL });
    const later = new Date(Date.now() + TTL + 1000);
    await expect(consumeShare(t.db, id, later)).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
    await expect(consumeShare(t.db, "nope")).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
  });

  it("validates views, lifetime and payload size", async () => {
    await expect(create({ maxViews: 0 })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      create({ maxViews: MAX_SHARE_VIEWS + 1 })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(create({ ttlMs: 1000 })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(
      create({ ciphertext: "A".repeat(200_000) })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("requires at least viewer access to the credential", async () => {
    const stranger = await makeUser(t.db);
    await expect(
      createShare(
        t.db,
        { id: stranger.id, role: "member" },
        { ...blob, credentialId, maxViews: 1, ttlMs: TTL }
      )
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await addProjectMember(t.db, projectId, stranger.id, "viewer", owner.id);
    await expect(
      createShare(
        t.db,
        { id: stranger.id, role: "member" },
        { ...blob, credentialId, maxViews: 1, ttlMs: TTL }
      )
    ).resolves.toHaveProperty("id");
  });

  it("audits creation and each view without storing the blob", async () => {
    const { id } = await create();
    await consumeShare(t.db, id, new Date(), { ip: "1.2.3.4" });
    const rows = await t.db.select().from(auditLog);
    const actions = rows.map((r) => r.action).toSorted();
    expect(actions).toContain("share.create");
    expect(actions).toContain("share.view");
    const view = rows.find((r) => r.action === "share.view");
    expect(view?.targetId).toBe(credentialId);
    expect(view?.projectId).toBe(projectId);
    expect(JSON.stringify(rows)).not.toContain(blob.ciphertext);
  });

  it("stops working once its credential is deleted", async () => {
    const { id } = await create();
    await deleteCredential(t.db, actor(), credentialId);
    await expect(consumeShare(t.db, id)).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
  });

  it("stops working once its creator is offboarded", async () => {
    const contractor = await makeUser(t.db);
    await addProjectMember(t.db, projectId, contractor.id, "viewer", owner.id);
    const { id } = await createShare(
      t.db,
      { id: contractor.id, role: "member" },
      { ...blob, credentialId, maxViews: 3, ttlMs: TTL }
    );
    await offboardMember(t.db, actor(), contractor.id);
    await expect(consumeShare(t.db, id)).rejects.toMatchObject({
      code: "INVALID_LINK",
    });
  });

  it("is purged by maintenance when expired", async () => {
    const { id } = await create();
    await t.db
      .update(shareLink)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(shareLink.id, id));
    const result = await runMaintenance(t.db);
    expect(result.sharesPurged).toBe(1);
  });
});
