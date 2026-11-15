import type { Db } from "@/db/client";

import { listCredentials } from "./credentials";
import type { Actor } from "./members";
import { listProjects } from "./projects";

/**
 * Metadata for the ⌘K palette: every project and credential this actor may
 * see, built from the same access-checked list functions the pages use.
 * Archived projects are included only for their managers and admins.
 * Plaintext fields only; secrets never pass through here.
 */
export const getSearchIndex = async (db: Db, actor: Actor) => {
  const all = await listProjects(db, actor, { includeArchived: true });
  // Archived projects stay searchable only for those who can restore them.
  const projects = all.filter(
    (p) => p.archivedAt === null || p.permission === "manager"
  );
  const perProject = await Promise.all(
    projects.map(async (p) => {
      const credentials = await listCredentials(db, actor, p.id);
      return credentials.map((c) => ({
        archived: p.archivedAt !== null,
        id: c.id,
        needsRotation: c.needsRotation,
        projectId: p.id,
        projectName: p.name,
        tags: c.tags,
        title: c.title,
        type: c.type,
        url: c.url,
        username: c.username,
      }));
    })
  );
  return {
    credentials: perProject.flat(),
    projects: projects.map((p) => ({
      archived: p.archivedAt !== null,
      clientName: p.clientName,
      id: p.id,
      name: p.name,
    })),
  };
};
