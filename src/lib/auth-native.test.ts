import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { session, user } from "@/db/auth-schema";
import { auditLog } from "@/db/schema";
import { createApi } from "@/server/api";
import { parseTotpSecret, totp } from "@/server/totp";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";

import { ANDROID_CLIENT_ID, apkKeyHashOrigin } from "./android-app";
import { createAuth } from "./auth-factory";
import { EXTENSION_CLIENT_ID } from "./device-clients";

const BASE = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const APP_AGENT = "Warpkey/0.1.0 (Android 16; Test) Mobile";
const CERT = Array.from({ length: 32 }, () => "AB").join(":");

const cookiesFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** The ways the Android app signs in, spoken over plain HTTP as it speaks them. */
describe("native sign-in (integration)", () => {
  let t: TestDb;
  let auth: ReturnType<typeof createAuth>;

  beforeAll(async () => {
    t = await createTestDb();
    auth = createAuth({
      androidCerts: [CERT],
      baseURL: BASE,
      db: t.db,
      secret: "test-secret-test-secret-test-secret-0123",
    });
  });

  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const call = (
    path: string,
    { body, headers = {} }: { body?: unknown; headers?: HeadersInit } = {}
  ) =>
    auth.handler(
      new Request(`${BASE}/api/auth/${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: {
          "content-type": "application/json",
          origin: BASE,
          ...headers,
        },
        method: body === undefined ? "GET" : "POST",
      })
    );

  const signUpOwner = async () =>
    cookiesFrom(
      await call("sign-up/email", {
        body: { email: "owner@x.com", name: "Owner", password: PASSWORD },
      })
    );

  const whoAmI = async (token: string) => {
    const api = createApi(auth);
    const response = await api(
      z.object({}),
      ({ actor }) => actor
    )({
      request: new Request(`${BASE}/api/v1/me`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    });
    return {
      status: response.status,
      ...((await response.json()) as { email?: string }),
    };
  };

  const requestCode = async () => {
    const response = await call("device/code", {
      body: { client_id: ANDROID_CLIENT_ID },
      headers: { "user-agent": APP_AGENT },
    });
    return (await response.json()) as {
      device_code: string;
      expires_in: number;
      user_code: string;
      verification_uri_complete: string;
    };
  };

  const redeem = (deviceCode: string) =>
    call("device/token", {
      body: {
        client_id: ANDROID_CLIENT_ID,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      },
      headers: { "user-agent": APP_AGENT },
    });

  /** The web's two steps: opening the page claims the code, then Approve. */
  const approve = async (userCode: string, cookie: string) => {
    await call(`device?user_code=${userCode}`, { headers: { cookie } });
    return call("device/approve", {
      body: { userCode },
      headers: { cookie },
    });
  };

  it("signs the app in once someone approves its code on the web", async () => {
    const cookie = await signUpOwner();
    const code = await requestCode();
    expect(code.expires_in).toBe(600);
    expect(code.verification_uri_complete).toBe(
      `${BASE}/device?user_code=${code.user_code}`
    );

    await expect(approve(code.user_code, cookie)).resolves.toMatchObject({
      status: 200,
    });
    const response = await redeem(code.device_code);
    const { access_token: token } = (await response.json()) as {
      access_token: string;
    };
    await expect(whoAmI(token)).resolves.toMatchObject({
      email: "owner@x.com",
      status: 200,
    });
    const [event] = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "auth.device_sign_in"));
    expect(event).toMatchObject({ userAgent: APP_AGENT });
  });

  it("spends an approval on exactly one session", async () => {
    const code = await requestCode();
    await approve(code.user_code, await signUpOwner());
    await redeem(code.device_code);
    await expect(redeem(code.device_code)).resolves.toMatchObject({
      status: 400,
    });
    await expect(
      t.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "auth.device_sign_in"))
    ).resolves.toHaveLength(1);
  });

  it("gives nothing before approval, and only knows its own apps", async () => {
    const code = await requestCode();
    const pending = await redeem(code.device_code);
    await expect(pending.json()).resolves.toMatchObject({
      error: "authorization_pending",
    });
    await expect(
      call("device/code", { body: { client_id: "someone-else" } })
    ).resolves.toMatchObject({ status: 400 });
    await expect(
      call("device/code", { body: { client_id: EXTENSION_CLIENT_ID } })
    ).resolves.toMatchObject({ status: 200 });
    await expect(
      call("device/approve", { body: { userCode: code.user_code } })
    ).resolves.toMatchObject({ status: 401 });
  });

  it("opens no session for someone banned after approving", async () => {
    const cookie = await signUpOwner();
    const code = await requestCode();
    await approve(code.user_code, cookie);
    await t.db.update(user).set({ banned: true });
    await t.db.delete(session);
    const response = await redeem(code.device_code);
    expect(response.ok).toBeFalsy();
    await expect(t.db.select().from(session)).resolves.toStrictEqual([]);
  });

  it("lets the app finish a two-factor sign-in by returning the cookie", async () => {
    const cookie = await signUpOwner();
    const enabled = await call("two-factor/enable", {
      body: { password: PASSWORD },
      headers: { cookie },
    });
    const { totpURI } = (await enabled.json()) as { totpURI: string };
    const { secret } = parseTotpSecret(totpURI);
    await call("two-factor/verify-totp", {
      body: { code: await totp(secret) },
      headers: { cookie },
    });

    const challenge = await call("sign-in/email", {
      body: { email: "owner@x.com", password: PASSWORD },
    });
    await expect(challenge.clone().json()).resolves.toMatchObject({
      twoFactorRedirect: true,
    });
    const verified = await call("two-factor/verify-totp", {
      body: { code: await totp(secret) },
      headers: { cookie: cookiesFrom(challenge) },
    });
    const token = verified.headers.get("set-auth-token") ?? "";
    await expect(whoAmI(token)).resolves.toMatchObject({ status: 200 });
  });

  it("accepts passkey ceremonies from the signed Android app", () => {
    const options = auth.options.plugins.find((p) => p.id === "passkey") as {
      options?: { origin?: string[] };
    };
    expect(options.options?.origin).toStrictEqual([
      BASE,
      apkKeyHashOrigin(CERT),
    ]);
  });
});
