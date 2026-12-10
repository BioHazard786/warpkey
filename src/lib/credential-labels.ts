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
  ftp: {
    label: "FTP / SFTP",
    plain: ["url", "username"],
    secrets: ["password", "privateKey"],
    urlLabel: "Host",
  },
  login: {
    label: "Login",
    plain: ["url", "username"],
    secrets: ["password", "totpSecret"],
    urlLabel: "Login URL",
  },
  note: { label: "Secure note", plain: [], secrets: [], urlLabel: "URL" },
  rdp: {
    label: "Remote desktop (RDP)",
    plain: ["url", "username"],
    secrets: ["password"],
    urlLabel: "Host (e.g. host:3389)",
  },
  server: {
    label: "Server",
    plain: ["url", "username"],
    secrets: ["password", "privateKey"],
    urlLabel: "Host (e.g. host:22)",
  },
  ssh: {
    label: "SSH key",
    plain: ["url", "username"],
    secrets: ["privateKey"],
    urlLabel: "Host (e.g. host:22)",
  },
  vpn: {
    label: "VPN",
    plain: ["url", "username"],
    secrets: ["password"],
    urlLabel: "Server",
  },
  // The title is the network name, so only the password is needed.
  wifi: { label: "Wi-Fi", plain: [], secrets: ["password"], urlLabel: "URL" },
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
    day: "numeric",
    hour: "numeric",
    hour12: true,
    minute: "2-digit",
    month: "short",
    year: "numeric",
  });

export const formatDate = (date: Date | string | number) =>
  new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });
