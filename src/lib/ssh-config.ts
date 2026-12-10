/** What an ssh or server credential stores in its plaintext columns. */
export interface SshTarget {
  title: string;
  type: string;
  url?: string | null;
  username?: string | null;
}

export interface SshHost {
  alias: string;
  host: string;
  port: number | null;
  user: string | null;
}

const SSH_TYPES = new Set(["server", "ssh"]);

/** `host`, `host:2222`, `user@host`, `ssh://user@host:2222` or `[::1]:22`. */
export const parseHost = (
  value: string
): { host: string; port: number | null; user: string | null } | null => {
  const text = value
    .trim()
    .replace(/^ssh:\/\//iu, "")
    .replace(/\/.*$/u, "");
  const groups =
    /^(?:(?<user>[^@\s]+)@)?(?<host>\[[^\]\s]+\]|[^:\s]+)(?::(?<port>\d{1,5}))?$/u.exec(
      text
    )?.groups;
  if (!groups?.host) {
    return null;
  }
  const port = groups.port ? Number(groups.port) : null;
  return {
    host: groups.host.replaceAll(/^\[|\]$/gu, ""),
    port: port && port !== 22 && port <= 65_535 ? port : null,
    user: groups.user ?? null,
  };
};

export const hasSshTargets = (credentials: { type: string }[]) =>
  credentials.some((c) => SSH_TYPES.has(c.type));

/**
 * A value pasted into ~/.ssh/config must be one token: a newline or space would
 * let whoever edits the credential add a directive such as ProxyCommand.
 */
const token = (value: string | null | undefined) =>
  value && /^[^\s"'#\\]+$/u.test(value) ? value : null;

const slug = (title: string) =>
  title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "") || "host";

/** The ssh/server credentials that have a usable host, each with a unique alias. */
export const sshHosts = (
  credentials: SshTarget[]
): { hosts: SshHost[]; missing: string[] } => {
  const hosts: SshHost[] = [];
  const missing: string[] = [];
  const taken = new Map<string, number>();
  for (const c of credentials) {
    if (!SSH_TYPES.has(c.type)) {
      continue;
    }
    const parsed = c.url ? parseHost(c.url) : null;
    if (!parsed) {
      missing.push(c.title);
      continue;
    }
    const base = slug(c.title);
    const n = (taken.get(base) ?? 0) + 1;
    taken.set(base, n);
    hosts.push({
      alias: n === 1 ? base : `${base}-${n}`,
      host: parsed.host,
      port: parsed.port,
      user: token(c.username) ?? parsed.user,
    });
  }
  return { hosts, missing };
};

/** A block to paste into ~/.ssh/config; keys are expected at ~/.ssh/<alias>. */
export const sshConfig = (hosts: SshHost[]): string =>
  hosts
    .map((h) =>
      [
        `Host ${h.alias}`,
        `  HostName ${h.host}`,
        ...(h.user ? [`  User ${h.user}`] : []),
        ...(h.port ? [`  Port ${h.port}`] : []),
        `  IdentityFile ~/.ssh/${h.alias}`,
      ].join("\n")
    )
    .join("\n\n");
