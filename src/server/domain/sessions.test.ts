import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { session } from "@/db/auth-schema";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { makeUser } from "@/test/factories";

import { NotFoundError } from "./errors";
import { listSessions, revokeSession } from "./sessions";

const HOUR = 3_600_000;

describe("own sessions", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const addSession = (userId: string, expiresInMs = HOUR) => {
    const id = crypto.randomUUID();
    return t.db
      .insert(session)
      .values({
        expiresAt: new Date(Date.now() + expiresInMs),
        id,
        token: `tok-${id}`,
        updatedAt: new Date(),
        userAgent: "UA",
        userId,
      })
      .then(() => id);
  };

  it("lists only my live sessions and flags the current one, without tokens", async () => {
    const me = await makeUser(t.db);
    const other = await makeUser(t.db);
    const current = await addSession(me.id);
    await addSession(me.id);
    await addSession(me.id, -HOUR);
    await addSession(other.id);
    const rows = await listSessions(t.db, me.id, current);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.current).map((r) => r.id)).toStrictEqual([
      current,
    ]);
    expect(Object.keys(rows[0] ?? {}).toSorted()).toStrictEqual([
      "createdAt",
      "current",
      "id",
      "userAgent",
    ]);
  });

  it("revokes only my own sessions", async () => {
    const me = await makeUser(t.db);
    const other = await makeUser(t.db);
    const mine = await addSession(me.id);
    const theirs = await addSession(other.id);
    await expect(revokeSession(t.db, me.id, theirs)).rejects.toBeInstanceOf(
      NotFoundError
    );
    await revokeSession(t.db, me.id, mine);
    await expect(
      t.db.select().from(session).where(eq(session.id, mine))
    ).resolves.toHaveLength(0);
    await expect(
      t.db.select().from(session).where(eq(session.id, theirs))
    ).resolves.toHaveLength(1);
  });
});
