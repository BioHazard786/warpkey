import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { session, user } from "@/db/auth-schema";
import { auditLog, authLink } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeAccount, makeLink, makeUser } from "@/test/factories";

import {
  ConflictError,
  ForbiddenError,
  InvalidInputError,
  InvalidLinkError,
} from "./errors";
import {
  acceptReset,
  createInvite,
  createResetLink,
  getInviteInfo,
  getResetInfo,
  listPendingLinks,
  revokeLink,
} from "./invites";

const HOUR = 3_600_000;

const actorOf = (u: { id: string; role: string | null }) => ({
  id: u.id,
  role: u.role as "owner" | "admin" | "member",
});

describe("invites and reset links", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  describe(createInvite, () => {
    it("lets an owner invite an admin and returns a token that expires in 72h", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const { token, expiresAt } = await createInvite(t.db, actorOf(owner), {
        email: "New@X.com",
        role: "admin",
      });
      expect(token.length).toBeGreaterThanOrEqual(43);
      expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(71 * HOUR);
      expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(72 * HOUR);
      const [row] = await t.db.select().from(authLink);
      expect(row).toMatchObject({
        createdBy: owner.id,
        email: "new@x.com",
        role: "admin",
        type: "invite",
      });
      // The raw token is never stored.
      expect(row.tokenHash).not.toBe(token);
    });

    it("lets an admin invite members but not admins", async () => {
      const admin = await makeUser(t.db, { role: "admin" });
      await createInvite(t.db, actorOf(admin), {
        email: "m@x.com",
        role: "member",
      });
      await expect(
        createInvite(t.db, actorOf(admin), { email: "a@x.com", role: "admin" })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("forbids plain members", async () => {
      const member = await makeUser(t.db, { role: "member" });
      await expect(
        createInvite(t.db, actorOf(member), {
          email: "x@x.com",
          role: "member",
        })
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects an email that already has an account", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      await makeUser(t.db, { email: "taken@x.com" });
      await expect(
        createInvite(t.db, actorOf(owner), {
          email: "TAKEN@x.com",
          role: "member",
        })
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("replaces an earlier pending invite for the same email", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const first = await createInvite(t.db, actorOf(owner), {
        email: "n@x.com",
        role: "member",
      });
      const second = await createInvite(t.db, actorOf(owner), {
        email: "n@x.com",
        role: "member",
      });
      const rows = await t.db.select().from(authLink);
      expect(rows).toHaveLength(1);
      await expect(getInviteInfo(t.db, first.token)).resolves.toBeNull();
      await expect(getInviteInfo(t.db, second.token)).resolves.toStrictEqual({
        email: "n@x.com",
        role: "member",
      });
    });
  });

  describe(getInviteInfo, () => {
    it("returns null for unknown, expired, and used tokens", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const expired = await makeLink(t.db, {
        createdBy: owner.id,
        email: "e@x.com",
        expiresInMs: -1,
      });
      const used = await makeLink(t.db, {
        createdBy: owner.id,
        email: "u@x.com",
        used: true,
      });
      await expect(getInviteInfo(t.db, "nope")).resolves.toBeNull();
      await expect(getInviteInfo(t.db, expired)).resolves.toBeNull();
      await expect(getInviteInfo(t.db, used)).resolves.toBeNull();
    });
  });

  describe(createResetLink, () => {
    it("issues a 1h link tied to the target user", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { email: "m@x.com" });
      const { token, expiresAt } = await createResetLink(
        t.db,
        actorOf(owner),
        member.id
      );
      expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(HOUR);
      await expect(getResetInfo(t.db, token)).resolves.toStrictEqual({
        email: "m@x.com",
        name: member.name,
      });
    });

    it("refuses members who only sign in with OAuth, since they have no password", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const oauthOnly = await makeUser(t.db, { name: "Sam" });
      await makeAccount(t.db, oauthOnly.id, "google");
      await expect(
        createResetLink(t.db, actorOf(owner), oauthOnly.id)
      ).rejects.toMatchObject({
        code: "INVALID_INPUT",
        message: expect.stringContaining("Google"),
      });
      await expect(
        createResetLink(t.db, actorOf(owner), oauthOnly.id)
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it("still resets members who have a password alongside OAuth", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const both = await makeUser(t.db, {});
      await makeAccount(t.db, both.id, "google");
      await makeAccount(t.db, both.id, "credential");
      await expect(
        createResetLink(t.db, actorOf(owner), both.id)
      ).resolves.toHaveProperty("token");
    });

    it("lets admins reset members but not admins or the owner", async () => {
      const admin = await makeUser(t.db, { role: "admin" });
      const otherAdmin = await makeUser(t.db, { role: "admin" });
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await createResetLink(t.db, actorOf(admin), member.id);
      await Promise.all(
        [otherAdmin, owner].map((target) =>
          expect(
            createResetLink(t.db, actorOf(admin), target.id)
          ).rejects.toBeInstanceOf(ForbiddenError)
        )
      );
    });
  });

  describe(acceptReset, () => {
    it("sets the password, burns the link, and revokes every session", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { email: "m@x.com" });
      await t.db.insert(session).values({
        expiresAt: new Date(Date.now() + HOUR),
        id: crypto.randomUUID(),
        token: crypto.randomUUID(),
        updatedAt: new Date(),
        userId: member.id,
      });
      const { token } = await createResetLink(t.db, actorOf(owner), member.id);
      const calls: [string, string][] = [];
      await acceptReset(t.db, token, "new password 123", {
        setPassword: (id, pw) => {
          calls.push([id, pw]);
          return Promise.resolve();
        },
      });
      expect(calls).toStrictEqual([[member.id, "new password 123"]]);
      await expect(t.db.select().from(session)).resolves.toHaveLength(0);
      await expect(getResetInfo(t.db, token)).resolves.toBeNull();
      await expect(
        acceptReset(t.db, token, "again", {
          setPassword: () => Promise.resolve(),
        })
      ).rejects.toBeInstanceOf(InvalidLinkError);
    });

    it("rejects an invite token used as a reset token", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "n@x.com",
      });
      await expect(
        acceptReset(t.db, token, "whatever pw", {
          setPassword: () => Promise.resolve(),
        })
      ).rejects.toBeInstanceOf(InvalidLinkError);
    });
  });

  describe(revokeLink, () => {
    it("deletes a pending link; members cannot", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "n@x.com",
      });
      const [link] = await t.db.select().from(authLink);
      await expect(
        revokeLink(t.db, actorOf(member), link.id)
      ).rejects.toBeInstanceOf(ForbiddenError);
      await revokeLink(t.db, actorOf(owner), link.id);
      await expect(getInviteInfo(t.db, token)).resolves.toBeNull();
      await expect(
        t.db
          .select()
          .from(authLink)
          .where(and(eq(authLink.id, link.id)))
      ).resolves.toHaveLength(0);
    });
  });

  describe("revokeLink rank", () => {
    it("stops admins revoking links they could not have created", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const admin = await makeUser(t.db, { role: "admin" });
      const member = await makeUser(t.db, { role: "member" });
      await makeLink(t.db, {
        createdBy: owner.id,
        email: "a@x.com",
        role: "admin",
      });
      await makeLink(t.db, {
        createdBy: owner.id,
        email: "m@x.com",
        role: "member",
      });
      await makeLink(t.db, {
        createdBy: owner.id,
        email: owner.email,
        type: "reset",
        userId: owner.id,
      });
      const links = await t.db.select().from(authLink);
      const adminInvite = links.find((l) => l.role === "admin");
      const memberInvite = links.find(
        (l) => l.type === "invite" && l.role === "member"
      );
      const ownerReset = links.find((l) => l.userId === owner.id);
      expect(member.id).toBeTruthy();
      await expect(
        revokeLink(t.db, actorOf(admin), adminInvite?.id ?? "")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        revokeLink(t.db, actorOf(admin), ownerReset?.id ?? "")
      ).rejects.toBeInstanceOf(ForbiddenError);
      await revokeLink(t.db, actorOf(admin), memberInvite?.id ?? "");
      await revokeLink(t.db, actorOf(owner), adminInvite?.id ?? "");
      await expect(t.db.select().from(authLink)).resolves.toHaveLength(1);
    });
  });

  it("keeps users untouched by link operations", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await createInvite(t.db, actorOf(owner), {
      email: "n@x.com",
      role: "member",
    });
    await expect(t.db.select().from(user)).resolves.toHaveLength(1);
  });

  describe(listPendingLinks, () => {
    it("lists only live links, admin-only, without token material", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      await makeLink(t.db, { createdBy: owner.id, email: "live@x.com" });
      await makeLink(t.db, {
        createdBy: owner.id,
        email: "old@x.com",
        expiresInMs: -1,
      });
      await makeLink(t.db, {
        createdBy: owner.id,
        email: "used@x.com",
        used: true,
      });
      const list = await listPendingLinks(t.db, actorOf(owner));
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ email: "live@x.com", type: "invite" });
      expect(Object.keys(list[0])).not.toContain("tokenHash");
      await expect(
        listPendingLinks(t.db, actorOf(member))
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("audit trail", () => {
    it("records invites, reset links and revocations without tokens", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const member = await makeUser(t.db, { role: "member" });
      const invite = await createInvite(t.db, actorOf(owner), {
        email: "n@x.com",
        role: "member",
      });
      const reset = await createResetLink(t.db, actorOf(owner), member.id);
      await revokeLink(t.db, actorOf(owner), invite.id);
      const events = await t.db.select().from(auditLog);
      expect(events.map((e) => e.action)).toStrictEqual([
        "member.invite",
        "member.reset_link",
        "member.link_revoke",
      ]);
      const dump = JSON.stringify(events);
      expect(dump).not.toContain(invite.token);
      expect(dump).not.toContain(reset.token);
    });
  });
});
