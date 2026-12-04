import { createServerFn } from "@tanstack/react-start";

import { db } from "@/db";
import { getSettings } from "@/server/domain/projects";
import { updateSettings } from "@/server/domain/settings";
import { authMiddleware, sessionMiddleware } from "@/server/middleware";
import { settingsSchema } from "@/server/schemas";

export const getSettingsFn = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(async () => {
    const { membersCanCreateProjects, requireStrongAuth } =
      await getSettings(db);
    return { membersCanCreateProjects, requireStrongAuth };
  });

export const updateSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(settingsSchema)
  .handler(async ({ context, data }) => {
    await updateSettings(db, context.actor, data);
    return { ok: true };
  });
