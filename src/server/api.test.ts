import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { user } from "@/db/auth-schema";
import { createAuth } from "@/lib/auth-factory";
import {
  ConflictError,
  ForbiddenError,
  InvalidInputError,
  InvalidLinkError,
  NotFoundError,
} from "@/server/domain/errors";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";

import { createApi } from "./api";

const BASE = "http://localhost:3000";

describe("/api/v1 handler (integration)", () => {
  let t: TestDb;
  let auth: ReturnType<typeof createAuth>;
  let api: ReturnType<typeof createApi>;

  beforeAll(async () => {
    t = await createTestDb();
    auth = createAuth({
      baseURL: BASE,
      db: t.db,
      secret: "test-secret-test-secret-test-secret-0123",
    });
    api = createApi(auth);
  });

  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  // A native client: plain HTTP with no Origin header and no cookie jar.
  const authPost = (
    path: string,
    body: unknown,
    headers: Record<string, string> = {}
  ) =>
    auth.handler(
      new Request(`${BASE}/api/auth/${path}`, {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
      })
    );

  const signUpOwner = async () => {
    const response = await authPost("sign-up/email", {
      email: "owner@x.com",
      name: "Owner",
      password: "correct horse battery",
    });
    const token = response.headers.get("set-auth-token") ?? "";
    const cookie = response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return { bearer: { authorization: `Bearer ${token}` }, cookie, token };
  };

  const echo = (schema: z.ZodType = z.object({})) =>
    api(schema, ({ actor, data }) => ({ data, role: actor.role }));

  const call = async (
    handler: ReturnType<typeof echo>,
    {
      body,
      headers,
      method = "GET",
      params = {},
      query = "",
    }: {
      body?: string;
      headers?: Record<string, string>;
      method?: string;
      params?: Record<string, string>;
      query?: string;
    } = {}
  ) => {
    const response = await handler({
      params,
      request: new Request(`${BASE}/api/v1/x${query}`, {
        body,
        headers,
        method,
      }),
    });
    return { body: (await response.json()) as unknown, response };
  };

  it("hands out a token on sign-in and resolves the actor from it", async () => {
    const { bearer, token } = await signUpOwner();
    expect(token).not.toBe("");
    const { body, response } = await call(echo(), { headers: bearer });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toStrictEqual({ data: {}, role: "owner" });
  });

  it("rejects a request with no or a bogus token", async () => {
    await signUpOwner();
    const bare = await call(echo());
    const bogus = await call(echo(), {
      headers: { authorization: "Bearer nonsense" },
    });
    expect(bare.response.status).toBe(401);
    expect(bare.body).toMatchObject({ code: "UNAUTHORIZED" });
    expect(bogus.response.status).toBe(401);
  });

  it("never authorizes from a cookie, so browsers can't be tricked into calls", async () => {
    const { cookie } = await signUpOwner();
    await expect(
      auth.api.getSession({ headers: new Headers({ cookie }) })
    ).resolves.not.toBeNull();
    const only = await call(echo(), { headers: { cookie } });
    const withBadToken = await call(echo(), {
      headers: { authorization: "Bearer nonsense", cookie },
    });
    expect(only.response.status).toBe(401);
    expect(withBadToken.response.status).toBe(401);
  });

  it("rejects a banned user's token", async () => {
    const { bearer } = await signUpOwner();
    await t.db
      .update(user)
      .set({ banned: true })
      .where(eq(user.email, "owner@x.com"));
    const { response } = await call(echo(), { headers: bearer });
    expect(response.status).toBe(401);
  });

  it("ends the session when a native client signs out", async () => {
    const { bearer } = await signUpOwner();
    const signOut = await authPost("sign-out", {}, bearer);
    expect(signOut.status).toBe(200);
    const { response } = await call(echo(), { headers: bearer });
    expect(response.status).toBe(401);
  });

  it("merges query and body input, and path params win", async () => {
    const { bearer } = await signUpOwner();
    const schema = z.object({ id: z.string(), name: z.string() });
    const fromQuery = await call(echo(schema), {
      headers: bearer,
      params: { id: "path" },
      query: "?id=query&name=q",
    });
    const fromBody = await call(echo(schema), {
      body: JSON.stringify({ id: "body", name: "b" }),
      headers: bearer,
      method: "POST",
      params: { id: "path" },
    });
    expect(fromQuery.body).toMatchObject({ data: { id: "path", name: "q" } });
    expect(fromBody.body).toMatchObject({ data: { id: "path", name: "b" } });
  });

  it("answers 400 for input that fails validation or isn't a JSON object", async () => {
    const { bearer } = await signUpOwner();
    const handler = echo(z.object({ name: z.string() }));
    for (const body of ["{}", "{oops", "[1]", "null"]) {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is clearer
      const result = await call(handler, {
        body,
        headers: bearer,
        method: "POST",
      });
      expect(result.response.status).toBe(400);
      expect(result.body).toMatchObject({ code: "INVALID_INPUT" });
    }
  });

  it.each([
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new ConflictError(), 409, "CONFLICT"],
    [new InvalidInputError(), 400, "INVALID_INPUT"],
    [new InvalidLinkError(), 410, "INVALID_LINK"],
  ])("maps %s to its status", async (thrown, status, code) => {
    const { bearer } = await signUpOwner();
    const handler = api(z.object({}), () => {
      throw thrown;
    });
    const { body, response } = await call(handler, { headers: bearer });
    expect(response.status).toBe(status);
    expect(body).toStrictEqual({ code, message: thrown.message });
  });

  it("hides the details of unexpected errors", async () => {
    const { bearer } = await signUpOwner();
    const handler = api(z.object({}), () => {
      throw new Error("kek 1 is missing");
    });
    const { body, response } = await call(handler, { headers: bearer });
    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("kek");
  });

  it("applies the sign-in policy gate to every route", async () => {
    const { bearer } = await signUpOwner();
    const gated = createApi(auth, () => {
      throw new ForbiddenError("Add a passkey.");
    });
    const response = await gated(
      z.object({}),
      () => "secret"
    )({ request: new Request(`${BASE}/api/v1/me`, { headers: bearer }) });
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
