export type Role = "owner" | "admin" | "member";

const RANK: Record<Role, number> = { admin: 1, member: 0, owner: 2 };

export const asRole = (value: string | null | undefined): Role =>
  value === "owner" || value === "admin" ? value : "member";

export const hasRole = (role: Role, minimum: Role): boolean =>
  RANK[role] >= RANK[minimum];

/** An actor can manage someone only if they strictly outrank them. */
export const outranks = (actorRole: Role, targetRole: Role): boolean =>
  RANK[actorRole] > RANK[targetRole];
