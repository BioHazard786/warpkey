import type { Tone } from "@/components/event-timeline";

const ADDS = new Set([
  "create",
  "grant",
  "import",
  "invite",
  "restore",
  "unarchive",
]);
const REMOVES = new Set([
  "archive",
  "delete",
  "link_revoke",
  "offboard",
  "remove",
  "revoke",
]);
const READS = new Set(["download", "reveal", "totp", "view"]);

/** The status colour for an audit action, read from its verb (the last segment). */
export const actionTone = (action: string): Tone => {
  const verb = action.slice(action.lastIndexOf(".") + 1);
  if (ADDS.has(verb)) {
    return "up";
  }
  if (REMOVES.has(verb)) {
    return "down";
  }
  return READS.has(verb) ? "maintenance" : "degraded";
};
