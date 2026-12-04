import { env } from "cloudflare:workers";

/** The public URL of an invite or reset link. */
export const linkUrl = (path: "invite" | "reset", token: string): string =>
  `${env.BETTER_AUTH_URL.replace(/\/$/u, "")}/${path}/${token}`;
