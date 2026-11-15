import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";

describe("database migrations", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });

  afterAll(() => t.dispose());

  it("creates the auth and workspace tables", async () => {
    const { results } = await t.d1
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const table of [
      "user",
      "session",
      "account",
      "verification",
      "workspace_settings",
      "auth_link",
    ]) {
      expect(names).toContain(table);
    }
  });
});
