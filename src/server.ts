import handler from "@tanstack/react-start/server-entry";

import { db } from "@/db";
import { runMaintenance } from "@/server/domain/maintenance";
import { withSecurityHeaders } from "@/server/security-headers";

export default {
  fetch(request: Request, ...rest: unknown[]) {
    const handle = (r: Request) =>
      (handler.fetch as (r: Request, ...a: unknown[]) => Promise<Response>)(
        r,
        ...rest
      );
    return withSecurityHeaders(handle, request, import.meta.env.DEV);
  },

  scheduled(_event: unknown, _env: unknown, ctx: ExecutionContext) {
    ctx.waitUntil(runMaintenance(db));
  },
};
