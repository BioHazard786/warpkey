import { credentialInputSchema } from "@/lib/credential-types";
import type { CredentialInput } from "@/lib/credential-types";

// Header names used by Bitwarden, 1Password, the browsers and hand-made sheets.
const ALIASES = {
  fields: new Set(["fields"]),
  notes: new Set(["notes", "note"]),
  password: new Set(["password", "login_password"]),
  tags: new Set(["tags"]),
  title: new Set(["title", "name"]),
  totp: new Set(["totp", "login_totp", "otpauth"]),
  type: new Set(["type"]),
  url: new Set(["url", "login_uri", "website"]),
  username: new Set(["username", "login_username", "login"]),
};
type Column = keyof typeof ALIASES;
type Read = (column: Column) => string;

const MAX_TAG_LENGTH = 30;
const MAX_TAGS = 10;
// Bitwarden joins several URLs with commas; a comma inside one URL is left alone.
const URL_SEPARATOR = /,(?=\s*[a-z][a-z0-9+.-]*:\/\/)/iu;

const hostOf = (url: string) =>
  URL.canParse(url) ? new URL(url).hostname : url;

const splitTags = (value: string) => {
  const all = value
    .split(/[;,]/u)
    .map((t) => t.trim())
    .filter(Boolean);
  const kept = all.filter((t) => t.length <= MAX_TAG_LENGTH).slice(0, MAX_TAGS);
  const fits = new Set(kept);
  return { dropped: all.filter((t) => !fits.has(t)), kept };
};

const toInput = (read: Read): CredentialInput | null => {
  const [url = "", ...extraUrls] = read("url").trim().split(URL_SEPARATOR);
  const username = read("username").trim();
  const password = read("password");
  const totpSecret = read("totp").trim();
  const tags = splitTags(read("tags"));
  // Anything without a field of its own goes into the notes, never dropped.
  const notes = [
    read("notes"),
    ...extraUrls,
    read("fields"),
    tags.dropped.length > 0 ? `Tags: ${tags.dropped.join(", ")}` : "",
  ]
    .filter((part) => part.trim())
    .join("\n\n");
  const isLogin = Boolean(url || username || password || totpSecret);
  if (!(isLogin || notes)) {
    return null;
  }
  return {
    secret: {
      notes: notes || undefined,
      password: password || undefined,
      totpSecret: totpSecret || undefined,
    },
    tags: tags.kept,
    title: read("title").trim() || hostOf(url) || username || "Untitled",
    type:
      !isLogin || read("type").trim().toLowerCase() === "note"
        ? "note"
        : "login",
    url: url || undefined,
    username: username || undefined,
  };
};

export interface Skipped {
  reason: string;
  row: number;
}

/** Turns a parsed CSV export (header row first) into credentials to create. */
export const mapImport = ([header = [], ...rows]: string[][]) => {
  const names = header.map((h) => h.trim().toLowerCase());
  const indexOf = (column: Column) =>
    names.findIndex((name) => ALIASES[column].has(name));
  const has = (column: Column) => indexOf(column) !== -1;
  if (!((has("password") || has("notes")) && (has("title") || has("url")))) {
    throw new Error(
      "These columns aren't recognised. Use a Bitwarden, 1Password or browser export, or a CSV with title, url, username, password and notes columns."
    );
  }

  const inputs: CredentialInput[] = [];
  const skipped: Skipped[] = [];
  for (const [index, cells] of rows.entries()) {
    // The header is row 1.
    const row = index + 2;
    const input = toInput((column) => cells[indexOf(column)] ?? "");
    if (!input) {
      skipped.push({ reason: "Nothing to import", row });
      continue;
    }
    const checked = credentialInputSchema.safeParse(input);
    if (checked.success) {
      inputs.push(input);
    } else {
      const [issue] = checked.error.issues;
      skipped.push({
        reason: `${issue?.path.join(".")}: ${issue?.message}`,
        row,
      });
    }
  }
  return { inputs, skipped };
};
