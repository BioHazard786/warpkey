import type { CredentialType } from "@/lib/credential-types";

export type SecretField =
  | "apiKey"
  | "env"
  | "password"
  | "privateKey"
  | "totpSecret";

interface TypeMeta {
  label: string;
  /** Plain (non-secret) inputs to show. */
  plain: ("url" | "username")[];
  secrets: SecretField[];
  urlLabel: string;
}

export const TYPE_META: Record<CredentialType, TypeMeta> = {
  api_key: {
    label: "API key",
    plain: ["url"],
    secrets: ["apiKey"],
    urlLabel: "Service URL",
  },
  database: {
    label: "Database",
    plain: ["url", "username"],
    secrets: ["password"],
    urlLabel: "Host / connection string",
  },
  env: { label: "Environment", plain: [], secrets: ["env"], urlLabel: "URL" },
  login: {
    label: "Login",
    plain: ["url", "username"],
    secrets: ["password", "totpSecret"],
    urlLabel: "Login URL",
  },
  note: { label: "Secure note", plain: [], secrets: [], urlLabel: "URL" },
  server: {
    label: "Server",
    plain: ["url", "username"],
    secrets: ["password", "privateKey"],
    urlLabel: "Host",
  },
  ssh: {
    label: "SSH key",
    plain: ["url", "username"],
    secrets: ["privateKey"],
    urlLabel: "Host",
  },
};

export const TYPE_ITEMS = Object.entries(TYPE_META).map(([value, m]) => ({
  label: m.label,
  value,
}));

export const SECRET_LABELS: Record<SecretField, string> = {
  apiKey: "API key",
  env: "Environment variables",
  password: "Password",
  privateKey: "Private key",
  totpSecret: "Authenticator secret (TOTP)",
};

export const formatDateTime = (date: Date | string | number) =>
  new Date(date).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const formatDate = (date: Date | string | number) =>
  new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });
