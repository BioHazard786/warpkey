const LABELS: Record<string, string> = {
  github: "GitHub",
  google: "Google",
  passkey: "Passkey",
  password: "Password",
};

/** Better Auth names email+password "credential"; people know it as a password. */
export const normalizeMethod = (providerId: string) =>
  providerId === "credential" ? "password" : providerId;

export const methodLabel = (method: string) => LABELS[method] ?? method;

export const LAST_METHOD_COOKIE = "better-auth.last_used_login_method";
export type LastMethod = "email" | "github" | "google" | "passkey";

/** The cookie is client-writable, so only known values are trusted. */
export const parseLastMethod = (value: unknown): LastMethod | null =>
  (["email", "github", "google", "passkey"] as const).find(
    (m) => m === value
  ) ?? null;
