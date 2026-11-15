import type { SignupCredentials } from "@/server/domain/signup";

export const INVITE_HEADER = "x-invite-token";
export const INVITE_COOKIE = "wk_invite";
export const SETUP_HEADER = "x-setup-token";
/** Error code on a refused sign-up; OAuth callbacks carry it to /login?error=. */
export const SIGNUP_DENIED = "SIGNUP_DENIED";
export const SETUP_COOKIE = "wk_setup";

const readCookie = (cookieHeader: string | null, name: string) => {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
};

interface RequestLike {
  headers?: Headers | null;
  request?: { headers: Headers } | null;
}

/**
 * Pulls the invite/setup tokens out of the request that triggered a signup.
 * Password signup sends a header; the OAuth callback carries a short-lived cookie.
 */
export const readSignupCredentials = (
  ctx: RequestLike | null | undefined,
  email: string
): SignupCredentials => {
  const headers = ctx?.headers ?? ctx?.request?.headers ?? null;
  return {
    email,
    inviteToken:
      headers?.get(INVITE_HEADER) ??
      readCookie(headers?.get("cookie") ?? null, INVITE_COOKIE),
    setupToken:
      headers?.get(SETUP_HEADER) ??
      readCookie(headers?.get("cookie") ?? null, SETUP_COOKIE),
  };
};
