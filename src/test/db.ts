import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { getPlatformProxy } from "wrangler";

import { createDb } from "@/db/client";
import type { Db } from "@/db/client";

const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle");
const STATEMENT_BREAKPOINT = "--> statement-breakpoint";

export interface TestDb {
  d1: D1Database;
  db: Db;
  dispose: () => Promise<void>;
  reset: () => Promise<void>;
}

const migrationStatements = (): string[] =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .toSorted()
    .flatMap((file) =>
      readFileSync(path.join(MIGRATIONS_DIR, file), "utf-8")
        .split(STATEMENT_BREAKPOINT)
        .map((s) => s.trim())
        .filter(Boolean)
    );

/** Real local D1 (miniflare, in-memory) with every migration in ./drizzle applied. */
export const createTestDb = async (): Promise<TestDb> => {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  const d1 = proxy.env.DB;

  await d1.batch(migrationStatements().map((s) => d1.prepare(s)));

  const reset = async () => {
    const { results } = await d1
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
      )
      .all<{ name: string }>();
    await d1.batch([
      d1.prepare("PRAGMA defer_foreign_keys = on"),
      ...results.map((t) => d1.prepare(`DELETE FROM "${t.name}"`)),
    ]);
  };

  return {
    d1,
    db: createDb(d1),
    dispose: () => proxy.dispose(),
    reset,
  };
};
