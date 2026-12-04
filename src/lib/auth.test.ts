import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { session, user } from "@/db/auth-schema";
import { authLink } from "@/db/schema";
import { parseTotpSecret, totp } from "@/server/totp";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeLink, makeUser } from "@/test/factories";

import { createAuth } from "./auth-factory";

const PASSWORD = "correct horse battery";

/** The cookies a response set, ready to send back. */
const headersFrom = (response: Response) =>
  new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

describe("auth signup gating (integration)", () => {
  let t: TestDb;
  let auth: ReturnType<typeof createAuth>;

  beforeAll(async () => {
    t = await createTestDb();
    auth = createAuth({
      baseURL: "http://localhost:3000",
      db: t.db,
      secret: "test-secret-test-secret-test-secret-0123",
    });
  });

  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const signUp = (email: string, headers: Record<string, string> = {}) =>
    auth.api.signUpEmail({
      body: { email, name: "Someone", password: PASSWORD },
      headers: new Headers(headers),
    });

  const userByEmail = async (email: string) => {
    const rows = await t.db.select().from(user).where(eq(user.email, email));
    return rows[0];
  };

  it("makes the first account the verified owner", async () => {
    await signUp("owner@x.com");
    await expect(userByEmail("owner@x.com")).resolves.toMatchObject({
      emailVerified: true,
      role: "owner",
    });
  });

  it("rejects an uninvited signup and creates no user", async () => {
    await makeUser(t.db, { role: "owner" });
    // The code makes Better Auth redirect OAuth callbacks to /login instead of showing JSON.
    await expect(signUp("stranger@x.com")).rejects.toMatchObject({
      body: { code: "SIGNUP_DENIED" },
      statusCode: 403,
    });
    await expect(userByEmail("stranger@x.com")).resolves.toBeUndefined();
  });

  it("rejects when only the invited email is known", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    await makeLink(t.db, { createdBy: owner.id, email: "new@x.com" });
    await expect(signUp("new@x.com")).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(userByEmail("new@x.com")).resolves.toBeUndefined();
  });

  it("accepts a valid invite, applies the role, and burns the link", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const token = await makeLink(t.db, {
      createdBy: owner.id,
      email: "new@x.com",
      role: "admin",
    });
    await signUp("new@x.com", { "x-invite-token": token });
    await expect(userByEmail("new@x.com")).resolves.toMatchObject({
      emailVerified: true,
      role: "admin",
    });
    const [link] = await t.db.select().from(authLink);
    expect(link.usedAt).not.toBeNull();

    await expect(
      signUp("second@x.com", { "x-invite-token": token })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects an invite token presented for a different email", async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const token = await makeLink(t.db, {
      createdBy: owner.id,
      email: "new@x.com",
    });
    await expect(
      signUp("other@x.com", { "x-invite-token": token })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("enforces the setup secret on the first signup when configured", async () => {
    const guarded = createAuth({
      baseURL: "http://localhost:3000",
      db: t.db,
      secret: "test-secret-test-secret-test-secret-0123",
      setupSecret: "letmein",
    });
    const attempt = (headers: Record<string, string>) =>
      guarded.api.signUpEmail({
        body: { email: "o@x.com", name: "O", password: PASSWORD },
        headers: new Headers(headers),
      });
    await expect(attempt({})).rejects.toMatchObject({ statusCode: 403 });
    await attempt({ "x-setup-token": "letmein" });
    const created = await userByEmail("o@x.com");
    expect(created?.role).toBe("owner");
  });

  it("refreshes the profile photo on every OAuth sign-in", () => {
    const withProviders = createAuth({
      baseURL: "http://localhost:3000",
      db: t.db,
      github: { clientId: "id", clientSecret: "secret" },
      google: { clientId: "id", clientSecret: "secret" },
      secret: "x".repeat(32),
    });
    const { github, google } = withProviders.options.socialProviders ?? {};
    expect(google?.overrideUserInfoOnSignIn).toBeTruthy();
    expect(github?.overrideUserInfoOnSignIn).toBeTruthy();
  });

  it("requires the passkey to verify the person, not just their presence", async () => {
    const options = await auth.api.generatePasskeyAuthenticationOptions();
    expect(options).toMatchObject({
      rpId: "localhost",
      userVerification: "required",
    });
  });

  it("gives a two-factor account no session on the password alone", async () => {
    const signedUp = await auth.api.signUpEmail({
      asResponse: true,
      body: { email: "owner@x.com", name: "Owner", password: PASSWORD },
    });
    const headers = headersFrom(signedUp);
    const { totpURI } = (await auth.api.enableTwoFactor({
      body: { password: PASSWORD },
      headers,
    })) as { totpURI: string };
    const { secret } = parseTotpSecret(totpURI);
    await auth.api.verifyTOTP({ body: { code: await totp(secret) }, headers });
    await t.db.delete(session);

    const result = await auth.api.signInEmail({
      body: { email: "owner@x.com", password: PASSWORD },
    });
    expect(result).toMatchObject({ twoFactorRedirect: true });
    await expect(t.db.select().from(session)).resolves.toStrictEqual([]);
  });
});
