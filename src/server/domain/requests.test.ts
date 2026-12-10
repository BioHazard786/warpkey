import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { auditLog, credential, projectMember } from "@/db/schema";
import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { revealCredential } from "./credentials";
import { ForbiddenError, InvalidLinkError } from "./errors";
import {
  createSecretRequest,
  fulfilSecretRequest,
  getSecretRequest,
  listSecretRequests,
  revokeSecretRequest,
} from "./requests";

const DAY = 86_400_000;

const answer = {
  secret: { password: "hunter22" },
  title: "Client's hosting",
  type: "login" as const,
  url: "https://host.example",
  username: "client",
};

describe("secret requests", () => {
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
    const editor = await makeUser(t.db, { role: "member" });
    const p = await makeProject(t.db, owner.id, { name: "Internal codename" });
    await addProjectMember(t.db, p.id, editor.id, "editor", owner.id);
    const asEditor = { id: editor.id, role: "member" as const };
    const request = await createSecretRequest(t.db, asEditor, {
      note: "Your cPanel login, please",
      projectId: p.id,
      title: "Hosting",
      ttlMs: DAY,
      type: "login",
    });
    return { asEditor, editor, owner, p, request };
  };

  it("needs editor access to ask", async () => {
    const { owner, p } = await setup();
    const viewer = await makeUser(t.db, { role: "member" });
    await addProjectMember(t.db, p.id, viewer.id, "viewer", owner.id);
    await expect(
      createSecretRequest(
        t.db,
        { id: viewer.id, role: "member" },
        { projectId: p.id, ttlMs: DAY }
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it("shows the client what is asked, but not the project's name", async () => {
    const { editor, request } = await setup();
    const shown = await getSecretRequest(t.db, request.token);
    expect(shown).toMatchObject({
      note: "Your cPanel login, please",
      requestedBy: editor.name,
      title: "Hosting",
      type: "login",
    });
    expect(JSON.stringify(shown)).not.toContain("Internal codename");
  });

  it("stores the answer encrypted, as the requester's credential, and audits it", async () => {
    const { asEditor, editor, p, request } = await setup();
    await fulfilSecretRequest(t.db, ring, request.token, answer, {
      ip: "203.0.113.9",
    });
    const [row] = await t.db.select().from(credential);
    expect(row).toMatchObject({
      createdBy: editor.id,
      projectId: p.id,
      tags: ["from client"],
      title: "Client's hosting",
    });
    expect(row?.ciphertext).not.toContain("hunter22");
    await expect(
      revealCredential(t.db, ring, asEditor, row?.id ?? "")
    ).resolves.toMatchObject({ password: "hunter22" });
    const [event] = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "request.fulfilled"));
    expect(event).toMatchObject({ actorId: null, ip: "203.0.113.9" });
    await expect(
      listSecretRequests(t.db, asEditor, p.id)
    ).resolves.toHaveLength(0);
  });

  it("can be answered only once, even by two at the same time", async () => {
    const { request } = await setup();
    const results = await Promise.allSettled([
      fulfilSecretRequest(t.db, ring, request.token, answer),
      fulfilSecretRequest(t.db, ring, request.token, answer),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(t.db.select().from(credential)).resolves.toHaveLength(1);
    await expect(getSecretRequest(t.db, request.token)).rejects.toThrow(
      InvalidLinkError
    );
  });

  it("refuses an invalid answer without using up the link", async () => {
    const { request } = await setup();
    await expect(
      fulfilSecretRequest(t.db, ring, request.token, { ...answer, title: "" })
    ).rejects.toThrow("Title is required");
    await expect(
      fulfilSecretRequest(t.db, ring, request.token, answer)
    ).resolves.toBeUndefined();
  });

  it("dies when it expires, is revoked, or the requester loses access", async () => {
    const { asEditor, editor, p, request } = await setup();
    await expect(
      getSecretRequest(t.db, request.token, new Date(Date.now() + 2 * DAY))
    ).rejects.toThrow(InvalidLinkError);

    const second = await createSecretRequest(t.db, asEditor, {
      projectId: p.id,
      ttlMs: DAY,
    });
    await revokeSecretRequest(t.db, asEditor, second.id);
    await expect(
      fulfilSecretRequest(t.db, ring, second.token, answer)
    ).rejects.toThrow(InvalidLinkError);

    await t.db.delete(projectMember).where(eq(projectMember.userId, editor.id));
    await expect(
      fulfilSecretRequest(t.db, ring, request.token, answer)
    ).rejects.toThrow(InvalidLinkError);
    await expect(t.db.select().from(credential)).resolves.toHaveLength(0);
  });
});
