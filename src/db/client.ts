import { drizzle } from "drizzle-orm/d1";

import * as authSchema from "./auth-schema";
import * as schema from "./schema";

export const fullSchema = { ...schema, ...authSchema };

export const createDb = (d1: D1Database) => drizzle(d1, { schema: fullSchema });

export type Db = ReturnType<typeof createDb>;
