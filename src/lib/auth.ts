import { tanstackStartCookies } from "better-auth/tanstack-start";
import { env } from "cloudflare:workers";

import { db } from "@/db";

import { parseCertFingerprints } from "./android-app";
import { createAuth } from "./auth-factory";

const provider = (id?: string, secret?: string) =>
  id && secret ? { clientId: id, clientSecret: secret } : undefined;

export const auth = createAuth({
  androidCerts: parseCertFingerprints(env.ANDROID_APP_CERT_SHA256),
  baseURL: env.BETTER_AUTH_URL,
  db,
  // tanstackStartCookies must stay last in the plugin list.
  extraPlugins: [tanstackStartCookies()],
  github: provider(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
  google: provider(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  secret: env.BETTER_AUTH_SECRET,
  setupSecret: env.SETUP_TOKEN,
});
