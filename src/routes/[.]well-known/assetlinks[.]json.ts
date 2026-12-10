import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { assetLinks, parseCertFingerprints } from "@/lib/android-app";

export const Route = createFileRoute("/.well-known/assetlinks.json")({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          assetLinks(parseCertFingerprints(env.ANDROID_APP_CERT_SHA256))
        ),
    },
  },
});
