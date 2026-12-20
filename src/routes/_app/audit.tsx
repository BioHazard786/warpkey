import {
  IconChevronRight,
  IconMoodSilence,
  IconUserOff,
} from "@tabler/icons-react";
import { createFileRoute, redirect, useHydrated } from "@tanstack/react-router";
import { cn } from "cn";
import { Fragment } from "react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader, Section } from "@/components/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { UserAvatar } from "@/components/user-avatar";
import { When } from "@/components/when";
import { byDay } from "@/lib/days";
import { hasRole } from "@/lib/roles";
import { auditLogFn } from "@/server/functions/vault";

type Entry = Awaited<ReturnType<typeof auditLogFn>>[number];

const LIMIT = 100;

const display = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.map(String).join(", ") || "none";
  }
  return typeof value === "string" ? value : JSON.stringify(value);
};

const AuditDetails = ({ details }: { details: Record<string, unknown> }) => (
  <dl className="grid w-fit grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-xs">
    {Object.entries(details).map(([key, value]) => (
      <Fragment key={key}>
        <dt className="text-muted-foreground">{key}</dt>
        <dd className="font-mono break-all">{display(value)}</dd>
      </Fragment>
    ))}
  </dl>
);

/** What the entry is about, by name when the entry recorded one. */
const targetOf = ({ meta, targetType }: Entry) => {
  const name = meta?.title ?? meta?.email ?? meta?.file;
  return typeof name === "string" ? name : targetType;
};

/** Who to name when nobody was signed in. Anything else without an actor lost its user. */
const NO_ACTOR: Record<string, string> = {
  "access.expired": "Warpkey",
  "request.fulfilled": "Client",
  "share.pin_failed": "Someone with the link",
  "share.view": "Someone with the link",
};

const ROW =
  "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors";

const RowBody = ({
  entry: r,
  expandable,
}: {
  entry: Entry;
  expandable: boolean;
}) => {
  const actor = r.actorName ?? NO_ACTOR[r.action] ?? "Deleted user";
  return (
    <>
      {r.actorName ? (
        <UserAvatar
          className="size-6"
          user={{ image: r.actorImage, name: actor }}
        />
      ) : (
        <Avatar className="size-6">
          <AvatarFallback>
            <IconUserOff aria-hidden className="size-3.5" />
          </AvatarFallback>
        </Avatar>
      )}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 leading-6">
        <span className="text-sm font-medium">{actor}</span>
        <code className="bg-muted rounded-md px-1.5 py-0.5 font-mono text-xs">
          {r.action}
        </code>
        <span className="text-muted-foreground min-w-0 truncate text-sm">
          {targetOf(r)}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-3 text-xs leading-6">
        <span className="text-muted-foreground font-mono tabular-nums">
          <When timeOnly value={r.createdAt} />
        </span>
        <IconChevronRight
          aria-hidden
          className={cn(
            "text-muted-foreground size-3.5 transition-transform group-aria-expanded/row:rotate-90",
            !expandable && "invisible"
          )}
        />
      </span>
    </>
  );
};

/** One change; its recorded details (and where it came from) open below it. */
const Row = ({ entry }: { entry: Entry }) => {
  const details = { ...entry.meta, ...(entry.ip ? { ip: entry.ip } : {}) };
  const expandable = Object.keys(details).length > 0;
  return (
    <li className="border-b">
      {expandable ? (
        <Collapsible>
          <CollapsibleTrigger variant="row">
            <RowBody entry={entry} expandable />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mb-3 ml-13 pr-4">
              <AuditDetails details={details} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className={ROW}>
          <RowBody entry={entry} expandable={false} />
        </div>
      )}
    </li>
  );
};

const Day = ({ children, first }: { children: ReactNode; first: Entry }) => (
  <section>
    <h2 className="bg-muted/40 text-muted-foreground border-b px-4 py-2 text-xs">
      <When dateOnly value={first.createdAt} />
    </h2>
    <ol>{children}</ol>
  </section>
);

const AuditPage = () => {
  const events = Route.useLoaderData();
  const hydrated = useHydrated();
  const days = byDay(events, (r) => new Date(r.createdAt), hydrated);
  return (
    <>
      <PageHeader
        description={`The last ${LIMIT} changes across the workspace: reveals, edits, shares and access.`}
        title="Audit log"
      />
      {events.length === 0 ? (
        <EmptyState
          description="Reveals, edits and shares across the workspace will show up here."
          icon={<IconMoodSilence />}
          title="Nothing has happened yet"
        />
      ) : (
        <Section aside={`${events.length} total`} title="Activity">
          {/* Hollow: rows sit on the page, one hairline apart; the last one has the frame below it. */}
          <div className="overflow-hidden rounded-xl border [&>section:last-child_li:last-child]:border-b-0">
            {days.map((entries) => (
              <Day first={entries[0] as Entry} key={entries[0]?.id}>
                {entries.map((r) => (
                  <Row entry={r} key={r.id} />
                ))}
              </Day>
            ))}
          </div>
        </Section>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/audit")({
  beforeLoad: ({ context }) => {
    if (!hasRole(context.user.role, "admin")) {
      throw redirect({ to: "/" });
    }
  },
  component: AuditPage,
  loader: () => auditLogFn({ data: { limit: LIMIT } }),
  head: () => ({ meta: [{ title: "Audit log · Warpkey" }] }),
});
