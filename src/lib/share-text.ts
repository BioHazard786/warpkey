import type { SecretPayload } from "@/lib/credential-types";

interface Shared {
  title: string;
  url?: string | null;
  username?: string | null;
}

const line = (label: string, value?: string | null) => {
  if (!value) {
    return [];
  }
  return value.includes("\n") ? [`${label}:`, value] : [`${label}: ${value}`];
};

/**
 * The plain text a recipient sees. Attachments and the TOTP seed are left out on
 * purpose: a seed would give a client permanent 2FA access, not a one-time look.
 */
export const formatShareText = (
  { title, url, username }: Shared,
  secret: SecretPayload
): string =>
  [
    title,
    ...line("URL", url),
    ...line("Username", username),
    ...line("Password", secret.password),
    ...line("API key", secret.apiKey),
    ...line("Private key", secret.privateKey),
    ...line("Environment", secret.env),
    ...(secret.fields ?? []).flatMap((f) => line(f.label, f.value)),
    ...line("Notes", secret.notes),
  ].join("\n");
