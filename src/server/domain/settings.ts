import type { Db } from "@/db/client";
import { workspaceSettings } from "@/db/schema";

import { requireRole } from "./actor";
import type { Actor } from "./actor";
import { auditInsert } from "./audit";
import { InvalidInputError } from "./errors";
import { hasStrongAuth } from "./strong-auth";

interface SettingsPatch {
  membersCanCreateProjects?: boolean;
  requireStrongAuth?: boolean;
}

/** Workspace settings belong to the owner alone. */
export const updateSettings = async (
  db: Db,
  actor: Actor,
  patch: SettingsPatch
): Promise<void> => {
  requireRole(actor, "owner");
  if (patch.requireStrongAuth && !(await hasStrongAuth(db, actor.id))) {
    throw new InvalidInputError(
      "Add a passkey or two-factor authentication to your own account first."
    );
  }
  await db.batch([
    db
      .insert(workspaceSettings)
      .values({ id: 1, ...patch })
      .onConflictDoUpdate({ set: patch, target: workspaceSettings.id }),
    auditInsert(db, {
      action: "settings.update",
      actorId: actor.id,
      meta: { ...patch },
      targetType: "settings",
    }),
  ]);
};
