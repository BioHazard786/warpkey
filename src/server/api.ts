import { z } from "zod";

import "@/lib/zod-messages";
import type { Auth } from "@/lib/auth-factory";

import { DomainError, InvalidInputError } from "./domain/errors";
import { resolveSession } from "./session-actor";
import type { SessionActor } from "./session-actor";

const STATUS_BY_CODE: Record<string, number> = {
  CONFLICT: 409,
  FORBIDDEN: 403,
  INVALID_INPUT: 400,
  INVALID_LINK: 410,
  NOT_FOUND: 404,
};

export interface ApiContext<T> {
  actor: SessionActor;
  data: T;
  sessionId: string;
}

interface RouteArgs {
  params?: Record<string, string>;
  request: Request;
}

// Responses can carry secrets, so nothing may cache them.
export const json = (body: unknown, status = 200): Response =>
  Response.json(body, { headers: { "Cache-Control": "no-store" }, status });

const failure = (status: number, code: string, message: string) =>
  json({ code, message }, status);

const errorResponse = (error: unknown): Response => {
  if (error instanceof DomainError) {
    return failure(
      STATUS_BY_CODE[error.code] ?? 400,
      error.code,
      error.message
    );
  }
  if (error instanceof z.ZodError) {
    return failure(400, "INVALID_INPUT", error.issues[0]?.message ?? "Invalid");
  }
  // oxlint-disable-next-line no-console -- the only trace of a 500 in Worker logs
  console.error(error);
  return failure(500, "INTERNAL", "Something went wrong. Please try again.");
};

const parseBody = (text: string): object => {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new InvalidInputError("The request body must be valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new InvalidInputError("The request body must be a JSON object.");
  }
  return body;
};

/** Query string or JSON body, with path params taking precedence over both. */
const readInput = async (
  request: Request,
  params: Record<string, string>
): Promise<unknown> => {
  if (request.method === "GET") {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return { ...query, ...params };
  }
  const text = await request.text();
  return { ...(text ? parseBody(text) : {}), ...params };
};

/**
 * Builds handlers for the JSON API native clients use. Only a bearer token
 * authenticates: cookies are dropped, so a browser can never be made to call
 * these routes with the user's web session (no CSRF surface).
 */
export const createApi =
  (auth: Auth, gate?: (actor: SessionActor) => Promise<void> | void) =>
  <S extends z.ZodType>(
    schema: S,
    handler: (context: ApiContext<z.output<S>>) => unknown
  ) =>
  async ({ params = {}, request }: RouteArgs): Promise<Response> => {
    try {
      const headers = new Headers(request.headers);
      headers.delete("cookie");
      const session = await resolveSession(auth, headers);
      if (!session) {
        return failure(401, "UNAUTHORIZED", "Please sign in.");
      }
      await gate?.(session.actor);
      const data = schema.parse(await readInput(request, params));
      return json((await handler({ ...session, data })) ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
