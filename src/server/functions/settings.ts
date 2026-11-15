import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db";
import { getSettings } from "@/server/domain/projects";
import { updateSettings } from "@/server/domain/settings";
import { authMiddleware } from "@/server/middleware";

export const getSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => {
    const settings = await getSettings(db);
    return { membersCanCreateProjects: settings.membersCanCreateProjects };
  });

export const updateSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ membersCanCreateProjects: z.boolean() }))
  .handler(async ({ context, data }) => {
    await updateSettings(db, context.actor, data);
    return { ok: true };
  });
