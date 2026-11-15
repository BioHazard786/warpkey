import type { getProjectFn } from "@/server/functions/vault";

export type CredentialMeta = Awaited<
  ReturnType<typeof getProjectFn>
>["credentials"][number];
