import { IconMoodSilence } from "@tabler/icons-react";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { EmptyState } from "@/components/empty-state";
import { ActivityFeed } from "@/components/projects/activity-feed";
import { hasRole } from "@/lib/roles";
import { auditLogFn } from "@/server/functions/vault";

const AuditPage = () => {
  const events = Route.useLoaderData();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-lg font-semibold">Audit log</h1>
      {events.length === 0 ? (
        <EmptyState
          description="Sign-ins, reveals, edits and shares across the workspace will show up here."
          icon={<IconMoodSilence />}
          title="Nothing has happened yet"
        />
      ) : (
        <ActivityFeed events={events} />
      )}
    </div>
  );
};

export const Route = createFileRoute("/_app/audit")({
  beforeLoad: ({ context }) => {
    if (!hasRole(context.user.role, "admin")) {
      throw redirect({ to: "/" });
    }
  },
  component: AuditPage,
  loader: () => auditLogFn({ data: { limit: 100 } }),
});
