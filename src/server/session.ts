import { getRequestHeaders } from "@tanstack/react-start/server";

import { auth } from "@/lib/auth";
import { asRole } from "@/lib/roles";
import type { Role } from "@/lib/roles";

export interface SessionActor {
  email: string;
  id: string;
  image: string | null;
  name: string;
  role: Role;
}

/** Resolves the signed-in user from the request cookies, or null. */
export const getSessionActor = async (): Promise<SessionActor | null> => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() });
  if (!session || session.user.banned) {
    return null;
  }
  return {
    email: session.user.email,
    id: session.user.id,
    image: session.user.image ?? null,
    name: session.user.name,
    role: asRole(session.user.role),
  };
};
