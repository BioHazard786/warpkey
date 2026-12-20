import { EventTimeline } from "@/components/event-timeline";
import { UserAvatar } from "@/components/user-avatar";
import { When } from "@/components/when";
import { actionTone } from "@/lib/audit-tone";
import type { auditLogFn } from "@/server/functions/vault";

type Event = Awaited<ReturnType<typeof auditLogFn>>[number];

const LABELS: Record<string, string> = {
  "access.credential.grant": "shared a credential",
  "access.credential.revoke": "revoked credential access",
  "access.expired": "time-bound access ended",
  "access.project.remove": "removed a project member",
  "access.project.set": "changed project access",
  "auth.device_sign_in": "signed in on a device",
  "credential.create": "created a credential",
  "credential.delete": "deleted a credential",
  "credential.download": "downloaded a file",
  "credential.import": "imported credentials",
  "credential.restore": "restored a version",
  "credential.reveal": "revealed a credential",
  "credential.totp": "viewed a one-time code",
  "credential.update": "updated a credential",
  "member.exposure_flag": "flagged a member's exposed credentials",
  "member.invite": "invited a member",
  "member.link_revoke": "revoked a link",
  "member.offboard": "offboarded a member",
  "member.reset_link": "created a reset link",
  "member.role_change": "changed a role",
  "request.create": "asked a client for a secret",
  "request.fulfilled": "a client sent a secret",
  "request.revoke": "cancelled a secret request",
  "share.create": "created a share link",
  "share.pin_failed": "someone entered a wrong share PIN",
  "share.view": "opened a share link",
  "project.archive": "archived the project",
  "project.create": "created the project",
  "project.unarchive": "restored the project",
  "project.update": "edited the project",
  "settings.update": "changed workspace settings",
};

const capitalise = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** A project's history on the family timeline rail, newest first. */
export const ActivityFeed = ({ events }: { events: Event[] }) => (
  <EventTimeline
    entries={events.map((event) => ({
      id: event.id,
      label: <When value={event.createdAt} />,
      // Events without a person (expiry, a client using a link) read as sentences.
      title: event.actorName ? (
        <span className="flex items-start gap-2">
          <UserAvatar
            className="size-5"
            user={{ image: event.actorImage, name: event.actorName }}
          />
          <span className="min-w-0">
            {event.actorName} {LABELS[event.action] ?? event.action}
          </span>
        </span>
      ) : (
        capitalise(LABELS[event.action] ?? event.action)
      ),
      tone: actionTone(event.action),
    }))}
  />
);
