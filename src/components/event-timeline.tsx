import { cn } from "cn";
import type { ReactNode } from "react";

/** The family's status colours, reused here for what an event did. */
export type Tone = "up" | "down" | "degraded" | "maintenance" | "paused";

const TONE_DOT: Record<Tone, string> = {
  degraded: "bg-degraded",
  down: "bg-down",
  maintenance: "bg-maintenance",
  paused: "bg-paused",
  up: "bg-up",
};

export interface TimelineEntry {
  body?: ReactNode;
  /** Chips under the entry: what it concerns, how it ended. */
  footer?: ReactNode;
  id: string | number;
  /** A small line above the title, usually when it happened. */
  label?: ReactNode;
  title: ReactNode;
  tone: Tone;
}

/** Events on a rail, each marked by a dot in its status colour. */
export const EventTimeline = ({ entries }: { entries: TimelineEntry[] }) => (
  <ol className="flex flex-col">
    {entries.map((entry) => (
      <li className="group/entry flex gap-4" key={entry.id}>
        <div aria-hidden className="flex flex-col items-center pt-1">
          <span
            className={cn(
              "ring-background size-2.5 shrink-0 rounded-full ring-4",
              TONE_DOT[entry.tone]
            )}
          />
          <span className="bg-border mt-2 w-px flex-1 group-last/entry:hidden" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 pb-7 group-last/entry:pb-0">
          {entry.label ? (
            <p className="text-muted-foreground text-xs leading-4 font-medium tabular-nums">
              {entry.label}
            </p>
          ) : null}
          <p className="text-sm leading-snug font-medium text-pretty">
            {entry.title}
          </p>
          {entry.body ? (
            <p className="text-muted-foreground text-sm leading-relaxed break-words whitespace-pre-wrap">
              {entry.body}
            </p>
          ) : null}
          {entry.footer ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {entry.footer}
            </div>
          ) : null}
        </div>
      </li>
    ))}
  </ol>
);
