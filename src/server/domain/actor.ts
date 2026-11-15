import { hasRole } from "@/lib/roles";
import type { Role } from "@/lib/roles";

import { ForbiddenError } from "./errors";

export interface Actor {
  id: string;
  role: Role;
}

export const requireRole = (actor: Actor, minimum: Role): void => {
  if (!hasRole(actor.role, minimum)) {
    throw new ForbiddenError();
  }
};
