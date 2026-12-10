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

const extras = (secret: SecretPayload) => [
  ...line("API key", secret.apiKey),
  ...line("Private key", secret.privateKey),
  ...line("Environment", secret.env),
  ...(secret.fields ?? []).flatMap((f) => line(f.label, f.value)),
];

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
    ...extras(secret),
    ...line("Notes", secret.notes),
  ].join("\n");

/** A whole project handed over in one link (see the project's handover dialog). */
export interface ShareBundle {
  items: (Shared & { secret: SecretPayload })[];
  project: string;
  version: 1;
}

export const isShareBundle = (value: unknown): value is ShareBundle =>
  typeof value === "object" &&
  value !== null &&
  "version" in value &&
  value.version === 1 &&
  "items" in value &&
  Array.isArray(value.items);

/** Columns Warpkey's own import (and Bitwarden's) understand. */
export const bundleRows = (bundle: ShareBundle): string[][] => [
  ["name", "url", "username", "password", "notes"],
  ...bundle.items.map(({ secret, title, url, username }) => [
    title,
    url ?? "",
    username ?? "",
    secret.password ?? "",
    [...extras(secret), ...line("Notes", secret.notes)].join("\n"),
  ]),
];
