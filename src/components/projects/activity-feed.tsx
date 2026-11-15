import {
  IconDownload,
  IconEye,
  IconKey,
  IconPencil,
  IconPlus,
  IconShare,
  IconShieldLock,
  IconTrash,
  IconUser,
} from "@tabler/icons-react";
import type { ComponentType } from "react";

import { Marker, MarkerContent } from "@/components/ui/marker";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { formatDate, formatDateTime } from "@/lib/credential-labels";
import type { auditLogFn } from "@/server/functions/vault";

type Event = Awaited<ReturnType<typeof auditLogFn>>[number];

const LABELS: Record<string, { icon: ComponentType; text: string }> = {
  "access.credential.grant": {
    icon: IconShieldLock,
    text: "shared a credential",
  },
  "access.credential.revoke": {
    icon: IconShieldLock,
    text: "revoked credential access",
  },
  "access.project.remove": {
    icon: IconShieldLock,
    text: "removed a project member",
  },
  "access.project.set": {
    icon: IconShieldLock,
    text: "changed project access",
  },
  "credential.create": { icon: IconPlus, text: "created a credential" },
  "credential.delete": { icon: IconTrash, text: "deleted a credential" },
  "credential.download": { icon: IconDownload, text: "downloaded a file" },
  "credential.restore": { icon: IconPencil, text: "restored a version" },
  "credential.reveal": { icon: IconEye, text: "revealed a credential" },
  "credential.totp": { icon: IconKey, text: "viewed a one-time code" },
  "credential.update": { icon: IconPencil, text: "updated a credential" },
  "member.invite": { icon: IconUser, text: "invited a member" },
  "member.link_revoke": { icon: IconUser, text: "revoked a link" },
  "member.offboard": { icon: IconUser, text: "offboarded a member" },
  "member.reset_link": { icon: IconUser, text: "created a reset link" },
  "member.role_change": { icon: IconUser, text: "changed a role" },
  "share.create": { icon: IconShare, text: "created a share link" },
  "share.view": { icon: IconEye, text: "opened a share link" },
  "project.archive": { icon: IconTrash, text: "archived the project" },
  "project.create": { icon: IconPlus, text: "created the project" },
  "project.unarchive": { icon: IconPlus, text: "restored the project" },
};

export const ActivityFeed = ({ events }: { events: Event[] }) => (
  <div className="flex flex-col gap-2">
    {events.map((event, index) => {
      const day = formatDate(event.createdAt);
      const previous = events[index - 1];
      const showDay = !previous || formatDate(previous.createdAt) !== day;
      const label = LABELS[event.action] ?? {
        icon: IconKey,
        text: event.action,
      };
      const Icon = label.icon;
      return (
        <div className="flex flex-col gap-2" key={event.id}>
          {showDay ? (
            <Marker variant="separator">
              <MarkerContent>{day}</MarkerContent>
            </Marker>
          ) : null}
          <Trace>
            <TraceLine>
              <TraceIcon>
                <Icon />
              </TraceIcon>
              <TraceTitle>
                {event.actorName ?? "Someone"} {label.text}
              </TraceTitle>
              <TraceDescription>
                {formatDateTime(event.createdAt)}
              </TraceDescription>
            </TraceLine>
          </Trace>
        </div>
      );
    })}
  </div>
);
