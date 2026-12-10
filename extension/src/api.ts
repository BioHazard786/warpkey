/// <reference types="chrome" />

export const CLIENT_ID = "warpkey-extension";

/** What the login-field icon needs: every page, asked for only when someone turns it on. */
export const ALL_SITES = ["https://*/*", "http://*/*"];

export interface Session {
  server: string;
  token: string;
}

export interface SearchCredential {
  archived: boolean;
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  type: string;
  url: string | null;
  username: string | null;
}

export interface Project {
  archivedAt: string | null;
  id: string;
  name: string;
  permission: "editor" | "manager" | "viewer" | null;
}

export interface Secret {
  password?: string;
  totpSecret?: string;
}

export const getSession = async (): Promise<Session | undefined> => {
  const { session } = await chrome.storage.local.get("session");
  return session as Session | undefined;
};

const messageOf = (body: unknown, status: number): string =>
  typeof body === "object" &&
  body !== null &&
  "message" in body &&
  typeof body.message === "string"
    ? body.message
    : `The server answered ${status}.`;

/** Calls the bearer-only JSON API; a 401 signs the extension out. */
export const api = async <T>(path: string, body?: object): Promise<T> => {
  const session = await getSession();
  if (!session) {
    throw new Error("Signed out.");
  }
  const response = await fetch(`${session.server}/api/v1/${path}`, {
    body: body ? JSON.stringify(body) : undefined,
    // Only the bearer token speaks for us, never the browser's web session.
    credentials: "omit",
    headers: {
      authorization: `Bearer ${session.token}`,
      "content-type": "application/json",
    },
    method: body ? "POST" : "GET",
  });
  if (response.status === 401) {
    await chrome.storage.local.remove("session");
  }
  if (!response.ok) {
    const failure: unknown = await response.json().catch(() => null);
    throw new Error(messageOf(failure, response.status));
  }
  return (await response.json()) as T;
};

export const reveal = (id: string) =>
  api<Secret>(`credentials/${id}/reveal`, {});

export const totpCode = (id: string) =>
  api<{ code: string }>(`credentials/${id}/totp`, {});
