import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { db } from "@/db";
import { apiRoute } from "@/server/api-route";
import { getSearchIndex } from "@/server/domain/search";

/** Metadata only: feeds the app's search and Autofill matching. */
export const Route = createFileRoute("/api/v1/search-index")({
  server: {
    handlers: {
      GET: apiRoute(z.object({}), ({ actor }) => getSearchIndex(db, actor)),
    },
  },
});
