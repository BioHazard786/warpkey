export type Permission = "viewer" | "editor" | "manager";

const LEVEL: Record<Permission, number> = { editor: 2, manager: 3, viewer: 1 };

/** Client-safe permission comparison (server enforcement lives in domain/access). */
export const atLeast = (
  have: Permission | null | undefined,
  need: Permission
): boolean => have !== null && have !== undefined && LEVEL[have] >= LEVEL[need];
