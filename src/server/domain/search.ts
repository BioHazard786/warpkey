import { and, eq } from "drizzle-orm";

import type { Db } from "@/db/client";
import { credential, credentialGrant, projectMember } from "@/db/schema";
import { hasRole } from "@/lib/roles";

import { unexpired } from "./access";
import type { Actor } from "./members";
import { listProjects } from "./projects";

const columns = {
  id: credential.id,
  needsRotation: credential.needsRotation,
  projectId: credential.projectId,
  tags: credential.tags,
  title: credential.title,
  type: credential.type,
  url: credential.url,
  username: credential.username,
};

/**
 * Metadata for the ⌘K palette: every project and credential this actor may
 * see. Archived projects are included only for their managers and admins.
 * Plaintext fields only; secrets never pass through here.
 *
 * Three queries however many projects there are (D1 caps queries per request):
 * the access-checked project list, credentials reachable through a project,
 * and credentials granted directly. The project list is the final filter.
 */
export const getSearchIndex = async (db: Db, actor: Actor) => {
  const all = await listProjects(db, actor, { includeArchived: true });
  // Archived projects stay searchable only for those who can restore them.
  const projects = all.filter(
    (p) => p.archivedAt === null || p.permission === "manager"
  );
  const byId = new Map(projects.map((p) => [p.id, p]));

  const [viaProject, viaGrant] = await Promise.all([
    hasRole(actor.role, "admin")
      ? db.select(columns).from(credential)
      : db
          .select(columns)
          .from(credential)
          .innerJoin(
            projectMember,
            and(
              eq(projectMember.projectId, credential.projectId),
              eq(projectMember.userId, actor.id),
              unexpired(projectMember.expiresAt)
            )
          ),
    db
      .select(columns)
      .from(credential)
      .innerJoin(
        credentialGrant,
        and(
          eq(credentialGrant.credentialId, credential.id),
          eq(credentialGrant.userId, actor.id),
          unexpired(credentialGrant.expiresAt)
        )
      ),
  ]);

  const seen = new Set<string>();
  const credentials = [];
  for (const c of [...viaProject, ...viaGrant]) {
    const p = byId.get(c.projectId);
    if (!p || seen.has(c.id)) {
      continue;
    }
    seen.add(c.id);
    credentials.push({
      ...c,
      archived: p.archivedAt !== null,
      projectName: p.name,
    });
  }

  return {
    credentials: credentials.toSorted((a, b) => a.title.localeCompare(b.title)),
    projects: projects.map((p) => ({
      archived: p.archivedAt !== null,
      clientName: p.clientName,
      id: p.id,
      name: p.name,
    })),
  };
};
