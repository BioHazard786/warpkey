import type { Auth } from "@/lib/auth-factory";
import { asRole } from "@/lib/roles";
import type { Role } from "@/lib/roles";

export interface SessionActor {
  email: string;
  id: string;
  image: string | null;
  name: string;
  role: Role;
}

/** The signed-in, non-banned user behind these request headers, or null. */
export const resolveSession = async (
  auth: Auth,
  headers: Headers
): Promise<{ actor: SessionActor; sessionId: string } | null> => {
  const session = await auth.api.getSession({ headers });
  if (!session || session.user.banned) {
    return null;
  }
  return {
    actor: {
      email: session.user.email,
      id: session.user.id,
      image: session.user.image ?? null,
      name: session.user.name,
      role: asRole(session.user.role),
    },
    sessionId: session.session.id,
  };
};
