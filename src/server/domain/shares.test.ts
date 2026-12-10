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
import {
  consumeShare,
  createProjectShare,
  createShare,
  MAX_PIN_FAILURES,
  MAX_SHARE_VIEWS,
  shareInfo,
} from "./shares";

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

  describe("with a PIN", () => {
    const pinned = { pinProof: "right-proof", pinSalt: "c2FsdA==" };

    it("tells the page it needs a PIN without spending a view", async () => {
      const { id } = await create(pinned);
      await expect(shareInfo(t.db, id)).resolves.toStrictEqual({
        kind: "credential",
        pinSalt: pinned.pinSalt,
      });
      await expect(
        consumeShare(t.db, id, new Date(), {}, pinned.pinProof)
      ).resolves.toStrictEqual(blob);
    });

    it("doesn't count a wrong PIN as a view, and stores only a hash of the proof", async () => {
      const { id } = await create({ ...pinned, maxViews: 1 });
      await expect(
        consumeShare(t.db, id, new Date(), {}, "wrong")
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      const [row] = await t.db
        .select()
        .from(shareLink)
        .where(eq(shareLink.id, id));
      expect(row).toMatchObject({ pinFailures: 1, views: 0 });
      expect(row?.pinProofHash).not.toBe(pinned.pinProof);
      await expect(
        consumeShare(t.db, id, new Date(), {}, pinned.pinProof)
      ).resolves.toStrictEqual(blob);
    });

    it("deletes the link after too many wrong PINs", async () => {
      const { id } = await create(pinned);
      for (let i = 1; i < MAX_PIN_FAILURES; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- each guess must land before the next
        await expect(consumeShare(t.db, id)).rejects.toMatchObject({
          code: "INVALID_INPUT",
        });
      }
      await expect(consumeShare(t.db, id)).rejects.toMatchObject({
        code: "INVALID_LINK",
      });
      await expect(
        consumeShare(t.db, id, new Date(), {}, pinned.pinProof)
      ).rejects.toMatchObject({ code: "INVALID_LINK" });
    });

    it("refuses half a PIN", async () => {
      await expect(create({ pinSalt: "c2FsdA==" })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      });
    });
  });

  describe(createProjectShare, () => {
    it("lets managers hand over a whole project, audited against the project", async () => {
      const { id } = await createProjectShare(t.db, actor(), {
        ...blob,
        maxViews: 1,
        projectId,
        ttlMs: TTL,
      });
      await expect(shareInfo(t.db, id)).resolves.toMatchObject({
        kind: "project",
      });
      await expect(consumeShare(t.db, id)).resolves.toStrictEqual(blob);
      const events = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.targetId, projectId));
      expect(events.map((e) => e.action).toSorted()).toStrictEqual([
        "share.create",
        "share.view",
      ]);
    });

    it("refuses editors", async () => {
      const editor = await makeUser(t.db);
      await addProjectMember(t.db, projectId, editor.id, "editor", owner.id);
      await expect(
        createProjectShare(
          t.db,
          { id: editor.id, role: "member" },
          { ...blob, maxViews: 1, projectId, ttlMs: TTL }
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });
});
