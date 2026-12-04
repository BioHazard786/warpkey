import { getRequestHeaders } from "@tanstack/react-start/server";

import { auth } from "@/lib/auth";

import { resolveSession } from "./session-actor";
import type { SessionActor } from "./session-actor";

export type { SessionActor } from "./session-actor";

/** Resolves the signed-in user from the request cookies, or null. */
export const getSessionActor = async (): Promise<SessionActor | null> => {
  const session = await resolveSession(auth, getRequestHeaders());
  return session?.actor ?? null;
};
