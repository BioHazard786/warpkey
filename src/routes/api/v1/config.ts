import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { db } from "@/db";
import { parseCertFingerprints } from "@/lib/android-app";
import { json } from "@/server/api";
import { hasUsers } from "@/server/domain/signup";

/** Public: what a native client needs before anyone has signed in. */
export const Route = createFileRoute("/api/v1/config")({
  server: {
    handlers: {
      GET: async () =>
        json({
          app: "warpkey",
          deviceAuth: true,
          // No native GitHub sign-in: the app signs in through the web and "Approve from web".
          github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
          googleClientId:
            env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
              ? env.GOOGLE_CLIENT_ID
              : null,
          needsSetup: !(await hasUsers(db)),
          // Android only offers passkeys to apps the server vouches for.
          passkeys:
            parseCertFingerprints(env.ANDROID_APP_CERT_SHA256).length > 0,
        }),
    },
  },
});
