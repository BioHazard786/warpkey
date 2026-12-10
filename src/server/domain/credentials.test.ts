import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  auditLog,
  credential,
  credentialGrant,
  credentialVersion,
} from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import {
  createCredential,
  deleteCredential,
  downloadAttachment,
  getTotpCode,
  importCredentials,
  listCredentials,
  listVersions,
  restoreVersion,
  revealVersion,
  revealCredential,
  updateCredential,
} from "./credentials";
import { ForbiddenError, InvalidInputError, NotFoundError } from "./errors";

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: (u.role ?? "member") as "owner" | "admin" | "member",
});

const input = (overrides: Record<string, unknown> = {}) => ({
  secret: { password: "hunter2", notes: "the staging box" },
  title: "WP admin",
  type: "login" as const,
  url: "https://acme.test/wp-admin",
  username: "admin",
  ...overrides,
});

describe("credentials", () => {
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
    const p = await makeProject(t.db, owner.id);
    return { owner, p };
  };

  /** A credential flagged for rotation, e.g. because someone who saw it left. */
  const flagged = async (secret?: Record<string, unknown>) => {
    const { owner, p } = await setup();
    const actor = actorOf(owner);
    const { id } = await createCredential(
      t.db,
      ring,
      actor,
      p.id,
      input(secret ? { secret } : {})
    );
    await t.db
      .update(credential)
      .set({ needsRotation: true })
      .where(eq(credential.id, id));
    const isFlagged = async () => {
      const [row] = await t.db
        .select()
        .from(credential)
        .where(eq(credential.id, id));
      return row.needsRotation;
    };
    return { actor, id, isFlagged };
  };

  describe(importCredentials, () => {
    it("encrypts every row and audits the import once", async () => {
      const { owner, p } = await setup();
      await expect(
        importCredentials(t.db, ring, actorOf(owner), p.id, [
          input({ title: "One" }),
          input({ secret: { password: "second" }, title: "Two" }),
        ])
      ).resolves.toStrictEqual({ count: 2 });

      const rows = await t.db.select().from(credential);
      expect(rows.map((r) => r.title).toSorted()).toStrictEqual(["One", "Two"]);
      expect(JSON.stringify(rows)).not.toContain("second");
      const two = rows.find((r) => r.title === "Two");
      await expect(
        revealCredential(t.db, ring, actorOf(owner), two?.id ?? "")
      ).resolves.toMatchObject({ password: "second" });
      const events = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "credential.import"));
      expect(events.map((e) => e.meta)).toStrictEqual([{ count: 2 }]);
    });

    it("requires editor on the project", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      await expect(
        importCredentials(t.db, ring, actorOf(viewer), p.id, [input()])
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.db.select().from(credential)).resolves.toStrictEqual([]);
    });

    it("writes nothing when a row is invalid or the batch is too big", async () => {
      const { owner, p } = await setup();
      await expect(
        importCredentials(t.db, ring, actorOf(owner), p.id, [
          input(),
          input({ title: " " }),
        ])
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        importCredentials(
          t.db,
          ring,
          actorOf(owner),
          p.id,
          Array.from({ length: 26 }, () => input())
        )
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(t.db.select().from(credential)).resolves.toStrictEqual([]);
    });
  });

  describe(createCredential, () => {
    it("stores only ciphertext for secrets and plaintext for searchable metadata", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ tags: ["wordpress", "prod"] })
      );
      const [row] = await t.db
        .select()
        .from(credential)
        .where(eq(credential.id, id));
      expect(row).toMatchObject({
        title: "WP admin",
        type: "login",
        username: "admin",
      });
      expect(row.tags).toStrictEqual(["wordpress", "prod"]);
      expect(JSON.stringify(row)).not.toContain("hunter2");
      expect(JSON.stringify(row)).not.toContain("staging box");
      expect(row.kekVersion).toBe(1);
    });

    it("requires editor on the project", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      const editor = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      await expect(
        createCredential(t.db, ring, actorOf(viewer), p.id, input())
      ).rejects.toBeInstanceOf(ForbiddenError);
      await createCredential(t.db, ring, actorOf(editor), p.id, input());
    });

    it("rejects a blank title and unknown types", async () => {
      const { owner, p } = await setup();
      await expect(
        createCredential(
          t.db,
          ring,
          actorOf(owner),
          p.id,
          input({ title: " " })
        )
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        createCredential(
          t.db,
          ring,
          actorOf(owner),
          p.id,
          input({ type: "bogus" })
        )
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it("enforces attachment size limits", async () => {
      const { owner, p } = await setup();
      const big = btoa("a".repeat(70_000));
      await expect(
        createCredential(
          t.db,
          ring,
          actorOf(owner),
          p.id,
          input({
            secret: {
              attachments: [{ data: big, mime: "text/plain", name: "big.txt" }],
            },
          })
        )
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it("writes an audit event without any secret material", async () => {
      const { owner, p } = await setup();
      await createCredential(t.db, ring, actorOf(owner), p.id, input());
      const events = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "credential.create"));
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        actorId: owner.id,
        projectId: p.id,
        targetType: "credential",
      });
      expect(JSON.stringify(events[0])).not.toContain("hunter2");
    });
  });

  describe(listCredentials, () => {
    it("returns metadata only and respects access", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      const grantee = await makeUser(t.db, { role: "member" });
      const outsider = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      const a = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ title: "A" })
      );
      await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ title: "B" })
      );
      await t.db.insert(credentialGrant).values({
        credentialId: a.id,
        grantedBy: owner.id,
        permission: "viewer",
        userId: grantee.id,
      });

      const forViewer = await listCredentials(t.db, actorOf(viewer), p.id);
      expect(forViewer.map((c) => c.title).toSorted()).toStrictEqual([
        "A",
        "B",
      ]);
      const keys = Object.keys(forViewer[0] ?? {});
      for (const secretKey of [
        "ciphertext",
        "iv",
        "wrappedDek",
        "dekIv",
        "kekVersion",
      ]) {
        expect(keys).not.toContain(secretKey);
      }

      const forGrantee = await listCredentials(t.db, actorOf(grantee), p.id);
      expect(forGrantee.map((c) => c.title)).toStrictEqual(["A"]);

      await expect(
        listCredentials(t.db, actorOf(outsider), p.id)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe(revealCredential, () => {
    it("decrypts for a viewer and writes an audit row", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      const secret = await revealCredential(t.db, ring, actorOf(viewer), id, {
        ip: "1.2.3.4",
        userAgent: "vitest",
      });
      expect(secret).toMatchObject({
        notes: "the staging box",
        password: "hunter2",
      });
      const [event] = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "credential.reveal"));
      expect(event).toMatchObject({
        actorId: viewer.id,
        ip: "1.2.3.4",
        projectId: p.id,
        targetId: id,
      });
      expect(JSON.stringify(event)).not.toContain("hunter2");
    });

    it("hides credentials from people without access", async () => {
      const { owner, p } = await setup();
      const outsider = await makeUser(t.db, { role: "member" });
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await expect(
        revealCredential(t.db, ring, actorOf(outsider), id)
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        t.db
          .select()
          .from(auditLog)
          .where(eq(auditLog.action, "credential.reveal"))
      ).resolves.toHaveLength(0);
    });

    it("refuses ciphertext moved to another credential (AAD binding)", async () => {
      const { owner, p } = await setup();
      const a = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      const b = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ title: "other" })
      );
      const [rowA] = await t.db
        .select()
        .from(credential)
        .where(eq(credential.id, a.id));
      await t.db
        .update(credential)
        .set({
          ciphertext: rowA.ciphertext,
          dekIv: rowA.dekIv,
          iv: rowA.iv,
          wrappedDek: rowA.wrappedDek,
        })
        .where(eq(credential.id, b.id));
      await expect(
        revealCredential(t.db, ring, actorOf(owner), b.id)
      ).rejects.toThrow(/operation/iu);
    });
  });

  describe(updateCredential, () => {
    it("lets an editor change metadata and secret, snapshotting the old version", async () => {
      const { owner, p } = await setup();
      const editor = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await updateCredential(t.db, ring, actorOf(editor), id, {
        secret: { password: "new-pass" },
        title: "WP admin (new)",
      });
      const secret = await revealCredential(t.db, ring, actorOf(owner), id);
      expect(secret.password).toBe("new-pass");
      const versions = await listVersions(t.db, actorOf(owner), id);
      expect(versions).toHaveLength(1);
      expect(versions[0]?.editedBy).toBe(editor.id);
      expect(Object.keys(versions[0] ?? {})).not.toContain("ciphertext");
    });

    it("forbids viewers, and allows a direct editor grant on just that credential", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      const grantee = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await expect(
        updateCredential(t.db, ring, actorOf(viewer), id, { title: "x" })
      ).rejects.toBeInstanceOf(ForbiddenError);
      await t.db.insert(credentialGrant).values({
        credentialId: id,
        grantedBy: owner.id,
        permission: "editor",
        userId: grantee.id,
      });
      await updateCredential(t.db, ring, actorOf(grantee), id, { title: "ok" });
    });

    it("keeps at most the last 20 versions", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      for (let i = 0; i < 23; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- sequential edits
        await updateCredential(t.db, ring, actorOf(owner), id, {
          secret: { password: `pw-${i}` },
        });
      }
      await expect(
        t.db
          .select()
          .from(credentialVersion)
          .where(eq(credentialVersion.credentialId, id))
      ).resolves.toHaveLength(20);
    });

    it("restores an earlier version", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ secret: { password: "original" } })
      );
      await updateCredential(t.db, ring, actorOf(owner), id, {
        secret: { password: "changed" },
      });
      const [version] = await listVersions(t.db, actorOf(owner), id);
      await restoreVersion(t.db, ring, actorOf(owner), version.id);
      const secret = await revealCredential(t.db, ring, actorOf(owner), id);
      expect(secret.password).toBe("original");
    });

    it("names the changed fields in the history, and lets editors view an old version, audited", async () => {
      const { owner, p } = await setup();
      const viewer = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ secret: { notes: "n", password: "original" } })
      );
      await updateCredential(t.db, ring, actorOf(owner), id, {
        secret: { notes: "n", password: "changed" },
      });
      const [version] = await listVersions(t.db, actorOf(owner), id);
      expect(version?.changedFields).toStrictEqual(["password"]);

      await expect(
        revealVersion(t.db, ring, actorOf(owner), version?.id ?? 0)
      ).resolves.toMatchObject({ password: "original" });
      const reveals = await t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "credential.reveal"));
      expect(reveals.map((r) => r.meta)).toStrictEqual([
        { version: version?.id },
      ]);
      await expect(
        revealVersion(t.db, ring, actorOf(viewer), version?.id ?? 0)
      ).rejects.toThrow(ForbiddenError);
    });

    it("treats an unchanged secret sent back with an edit as no change to it", async () => {
      const { actor, id, isFlagged } = await flagged();
      await updateCredential(t.db, ring, actor, id, {
        secret: { notes: "the staging box", password: "hunter2" },
        title: "Renamed",
      });
      await expect(isFlagged()).resolves.toBeTruthy();
      await expect(listVersions(t.db, actor, id)).resolves.toHaveLength(0);
    });

    it("keeps needsRotation when only the notes around a password change", async () => {
      const { actor, id, isFlagged } = await flagged();
      await updateCredential(t.db, ring, actor, id, {
        secret: { notes: "moved to rack 2", password: "hunter2" },
      });
      await expect(isFlagged()).resolves.toBeTruthy();
      await expect(listVersions(t.db, actor, id)).resolves.toHaveLength(1);
    });

    it("clears needsRotation when a credential that is only notes changes", async () => {
      const { actor, id, isFlagged } = await flagged({ notes: "door 1234" });
      await updateCredential(t.db, ring, actor, id, {
        secret: { notes: "door 9876" },
      });
      await expect(isFlagged()).resolves.toBeFalsy();
    });

    it("does not count restoring an old value as rotating it", async () => {
      const { actor, id, isFlagged } = await flagged();
      await updateCredential(t.db, ring, actor, id, {
        secret: { password: "second" },
      });
      await t.db
        .update(credential)
        .set({ needsRotation: true })
        .where(eq(credential.id, id));
      const [version] = await listVersions(t.db, actor, id);
      await restoreVersion(t.db, ring, actor, version.id);
      await expect(isFlagged()).resolves.toBeTruthy();
    });

    it("clears needsRotation when the secret changes", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await t.db
        .update(credential)
        .set({ needsRotation: true })
        .where(eq(credential.id, id));
      await updateCredential(t.db, ring, actorOf(owner), id, {
        secret: { password: "rotated" },
      });
      const [row] = await t.db
        .select()
        .from(credential)
        .where(eq(credential.id, id));
      expect(row.needsRotation).toBeFalsy();
    });
  });

  describe(deleteCredential, () => {
    it("requires project manager and removes grants and versions", async () => {
      const { owner, p } = await setup();
      const editor = await makeUser(t.db, { role: "member" });
      await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await updateCredential(t.db, ring, actorOf(owner), id, { title: "v2" });
      await expect(
        deleteCredential(t.db, actorOf(editor), id)
      ).rejects.toBeInstanceOf(ForbiddenError);
      await deleteCredential(t.db, actorOf(owner), id);
      await expect(t.db.select().from(credential)).resolves.toHaveLength(0);
      await expect(t.db.select().from(credentialVersion)).resolves.toHaveLength(
        0
      );
    });
  });

  describe(downloadAttachment, () => {
    it("returns the file, audits the download, and lists only metadata", async () => {
      const { owner, p } = await setup();
      const pem = "-----BEGIN KEY-----\nabc\n-----END KEY-----\n";
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({
          secret: {
            attachments: [
              {
                data: btoa(pem),
                mime: "application/x-pem-file",
                name: "id_ed25519",
              },
            ],
          },
          type: "ssh",
        })
      );
      const [listed] = await listCredentials(t.db, actorOf(owner), p.id);
      expect(listed?.attachments).toStrictEqual([
        {
          mime: "application/x-pem-file",
          name: "id_ed25519",
          size: pem.length,
        },
      ]);
      const file = await downloadAttachment(t.db, ring, actorOf(owner), id, 0);
      expect(atob(file.data)).toBe(pem);
      await expect(
        t.db
          .select()
          .from(auditLog)
          .where(eq(auditLog.action, "credential.download"))
      ).resolves.toHaveLength(1);
      await expect(
        downloadAttachment(t.db, ring, actorOf(owner), id, 5)
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe(getTotpCode, () => {
    it("computes a 6-digit code server-side without exposing the secret", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input({ secret: { totpSecret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" } })
      );
      const result = await getTotpCode(t.db, ring, actorOf(owner), id);
      expect(result.code).toMatch(/^\d{6}$/u);
      expect(result.remaining).toBeGreaterThan(0);
      expect(result.remaining).toBeLessThanOrEqual(30);
      expect(JSON.stringify(result)).not.toContain("GEZDGNBV");
    });

    it("errors when the credential has no TOTP secret", async () => {
      const { owner, p } = await setup();
      const { id } = await createCredential(
        t.db,
        ring,
        actorOf(owner),
        p.id,
        input()
      );
      await expect(
        getTotpCode(t.db, ring, actorOf(owner), id)
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });
});
