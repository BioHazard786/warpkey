import type { Db } from "@/db/client";
import { workspaceSettings } from "@/db/schema";

import { requireRole } from "./actor";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";

interface SettingsPatch {
  membersCanCreateProjects: boolean;
}

/** Workspace settings belong to the owner alone. */
export const updateSettings = async (
  db: Db,
  actor: Actor,
  patch: SettingsPatch
): Promise<void> => {
  requireRole(actor, "owner");
  await db.batch([
    db
      .insert(workspaceSettings)
      .values({ id: 1, ...patch })
      .onConflictDoUpdate({ set: patch, target: workspaceSettings.id }),
    auditInsert(db, {
      action: "settings.update",
      actorId: actor.id,
      meta: { membersCanCreateProjects: patch.membersCanCreateProjects },
      targetType: "settings",
    }),
  ]);
};
