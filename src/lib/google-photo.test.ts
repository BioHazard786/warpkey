import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { user } from "@/db/auth-schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeUser } from "@/test/factories";

import { createAuth } from "./auth-factory";

const BASE = "http://localhost:3000";
const PICTURE = "https://lh3.googleusercontent.com/a/new";

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const ID_TOKEN = [
  encode({ alg: "RS256" }),
  encode({
    email: "g@x.com",
    email_verified: true,
    name: "G",
    picture: PICTURE,
    sub: "google-1",
  }),
  "signature",
].join(".");

const photos = (isDefault?: boolean) =>
  Response.json({
    photos: [{ default: isDefault, metadata: { primary: true }, url: PICTURE }],
  });

describe("google default photo (integration)", () => {
  let t: TestDb;

  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());
  afterEach(() => vi.unstubAllGlobals());

  afterAll(() => t.dispose());

  /** Runs the real OAuth callback for an existing user; only Google itself is faked. */
  const signIn = async (people: () => Promise<Response>) => {
    const existing = await makeUser(t.db, {
      email: "g@x.com",
      image: "https://lh3.googleusercontent.com/a/old",
    });
    const asked: string[] = [];
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      asked.push(new URL(url).hostname);
      return url.startsWith("https://people.googleapis.com/")
        ? people()
        : Promise.resolve(
            Response.json({
              access_token: "access",
              expires_in: 3600,
              id_token: ID_TOKEN,
              token_type: "Bearer",
            })
          );
    });
    const auth = createAuth({
      baseURL: BASE,
      db: t.db,
      google: { clientId: "id", clientSecret: "secret" },
      secret: "x".repeat(32),
    });
    // The first sign-in links the account; the photo refreshes from the second on.
    for (const _ of ["link", "refresh"]) {
      // eslint-disable-next-line no-await-in-loop
      const start = await auth.api.signInSocial({
        asResponse: true,
        body: { callbackURL: "/", provider: "google" },
      });
      // eslint-disable-next-line no-await-in-loop
      const { url } = await start.json<{ url: string }>();
      const state = new URL(url).searchParams.get("state");
      // eslint-disable-next-line no-await-in-loop
      const done = await auth.handler(
        new Request(`${BASE}/api/auth/callback/google?code=c&state=${state}`, {
          headers: {
            cookie: start.headers
              .getSetCookie()
              .map((c) => c.split(";")[0])
              .join("; "),
          },
        })
      );
      expect(done.headers.get("location")).not.toContain("error");
      expect(done.headers.getSetCookie().join(",")).toContain("session_token");
    }
    expect(asked).toContain("people.googleapis.com");
    const [row] = await t.db
      .select({ image: user.image })
      .from(user)
      .where(eq(user.id, existing?.id ?? ""));
    return row?.image;
  };

  it("clears the saved photo when Google says it is a default", async () => {
    await expect(signIn(() => Promise.resolve(photos(true)))).resolves.toBe("");
  });

  it("keeps a real photo", async () => {
    await expect(signIn(() => Promise.resolve(photos()))).resolves.toBe(
      PICTURE
    );
  });

  it("still signs in, photo included, when the People API is off", async () => {
    await expect(
      signIn(() =>
        Promise.resolve(Response.json({ error: {} }, { status: 403 }))
      )
    ).resolves.toBe(PICTURE);
  });

  it("still signs in when the People API can't be reached", async () => {
    await expect(
      signIn(() => Promise.reject(new TypeError("network")))
    ).resolves.toBe(PICTURE);
  });
});
