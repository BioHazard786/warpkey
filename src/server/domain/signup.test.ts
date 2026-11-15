import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { user } from "@/db/auth-schema";
import { authLink } from "@/db/schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeLink, makeUser } from "@/test/factories";

import { authorizeSignup, completeSignup, SignupDeniedError } from "./signup";

describe("signup gating", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });

  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  describe(authorizeSignup, () => {
    it("allows the very first signup (owner bootstrap)", async () => {
      const decision = await authorizeSignup(t.db, { email: "a@x.com" });
      expect(decision.kind).toBe("owner");
    });

    it("requires the setup secret for the first signup when one is configured", async () => {
      await expect(
        authorizeSignup(
          t.db,
          { email: "a@x.com", setupToken: "nope" },
          { setupSecret: "s3cret" }
        )
      ).rejects.toBeInstanceOf(SignupDeniedError);
      const ok = await authorizeSignup(
        t.db,
        { email: "a@x.com", setupToken: "s3cret" },
        { setupSecret: "s3cret" }
      );
      expect(ok.kind).toBe("owner");
    });

    it("rejects an uninvited signup once a user exists", async () => {
      await makeUser(t.db, { role: "owner" });
      await expect(
        authorizeSignup(t.db, { email: "stranger@x.com" })
      ).rejects.toBeInstanceOf(SignupDeniedError);
    });

    it("accepts a valid invite token for the matching email (case-insensitive)", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "new@x.com",
        role: "admin",
      });
      const decision = await authorizeSignup(t.db, {
        email: "New@X.com",
        inviteToken: token,
      });
      expect(decision).toMatchObject({ kind: "invite", role: "admin" });
    });

    it("rejects knowing only the invited email (token is the credential)", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      await makeLink(t.db, { createdBy: owner.id, email: "new@x.com" });
      await expect(
        authorizeSignup(t.db, { email: "new@x.com" })
      ).rejects.toBeInstanceOf(SignupDeniedError);
    });

    it("rejects an invite token used with a different email", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "new@x.com",
      });
      await expect(
        authorizeSignup(t.db, { email: "other@x.com", inviteToken: token })
      ).rejects.toBeInstanceOf(SignupDeniedError);
    });

    it("rejects expired, used, and reset-type tokens", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const expired = await makeLink(t.db, {
        createdBy: owner.id,
        email: "e@x.com",
        expiresInMs: -1000,
      });
      const used = await makeLink(t.db, {
        createdBy: owner.id,
        email: "u@x.com",
        used: true,
      });
      const reset = await makeLink(t.db, {
        createdBy: owner.id,
        email: "r@x.com",
        type: "reset",
      });
      const cases = [
        { email: "e@x.com", inviteToken: expired },
        { email: "u@x.com", inviteToken: used },
        { email: "r@x.com", inviteToken: reset },
      ];
      await Promise.all(
        cases.map((c) =>
          expect(authorizeSignup(t.db, c)).rejects.toBeInstanceOf(
            SignupDeniedError
          )
        )
      );
    });
  });

  describe(completeSignup, () => {
    it("promotes the sole first user to owner and verifies the email", async () => {
      const u = await makeUser(t.db, { emailVerified: false, role: "member" });
      await completeSignup(t.db, { email: u.email, userId: u.id }, {});
      const [row] = await t.db.select().from(user).where(eq(user.id, u.id));
      expect(row.role).toBe("owner");
      expect(row.emailVerified).toBeTruthy();
    });

    it("applies the invite role, verifies the email, and burns the invite", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "n@x.com",
        role: "admin",
      });
      const u = await makeUser(t.db, {
        email: "n@x.com",
        emailVerified: false,
        role: "member",
      });
      await completeSignup(
        t.db,
        { email: u.email, userId: u.id },
        { inviteToken: token }
      );
      const [row] = await t.db.select().from(user).where(eq(user.id, u.id));
      expect(row).toMatchObject({ emailVerified: true, role: "admin" });
      const [link] = await t.db.select().from(authLink);
      expect(link.usedAt).not.toBeNull();
    });

    it("rolls back (deletes) a user whose invite was already consumed", async () => {
      const owner = await makeUser(t.db, { role: "owner" });
      const token = await makeLink(t.db, {
        createdBy: owner.id,
        email: "race@x.com",
        used: true,
      });
      const u = await makeUser(t.db, { email: "race@x.com" });
      await expect(
        completeSignup(
          t.db,
          { email: u.email, userId: u.id },
          { inviteToken: token }
        )
      ).rejects.toBeInstanceOf(SignupDeniedError);
      const rows = await t.db.select().from(user).where(eq(user.id, u.id));
      expect(rows).toHaveLength(0);
    });

    it("rolls back an unjustified user when an owner already exists", async () => {
      await makeUser(t.db, { role: "owner" });
      const u = await makeUser(t.db, { email: "sneak@x.com" });
      await expect(
        completeSignup(t.db, { email: u.email, userId: u.id }, {})
      ).rejects.toBeInstanceOf(SignupDeniedError);
      await expect(
        t.db.select().from(user).where(eq(user.id, u.id))
      ).resolves.toHaveLength(0);
    });
  });
});
