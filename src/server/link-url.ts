import { env } from "cloudflare:workers";

/** The public URL of an invite, reset or secret-request link. */
export const linkUrl = (
  path: "invite" | "reset" | "r",
  token: string
): string => `${env.BETTER_AUTH_URL.replace(/\/$/u, "")}/${path}/${token}`;
