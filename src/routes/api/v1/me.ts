import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { apiRoute } from "@/server/api-route";

export const Route = createFileRoute("/api/v1/me")({
  server: {
    handlers: { GET: apiRoute(z.object({}), ({ actor }) => actor) },
  },
});
