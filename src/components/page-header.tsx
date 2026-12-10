import { cn } from "cn";
import type { ReactNode } from "react";

import { Marker, MarkerContent } from "@/components/ui/marker";

/** Serif page title + one-line subtitle, as on every warp tool. */
export const PageHeader = ({
  actions,
  description,
  title,
}: {
  actions?: ReactNode;
  description?: ReactNode;
  title: ReactNode;
}) => (
  <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
    <div className="flex min-w-0 flex-col gap-2">
      <h1 className="font-serif text-2xl tracking-tight break-words sm:text-3xl">
        {title}
      </h1>
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      ) : null}
    </div>
    {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
  </div>
);

/** Mono section label over a hairline, the family's main structural device. */
export const Section = ({
  aside,
  children,
  className,
  title,
}: {
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  title: ReactNode;
}) => (
  <section className={cn("flex min-w-0 flex-col gap-3", className)}>
    <Marker variant="section">
      <MarkerContent>{title}</MarkerContent>
      {aside ? (
        <span className="flex items-center gap-2 tabular-nums">{aside}</span>
      ) : null}
    </Marker>
    {children}
  </section>
);

/** Readouts side by side, unboxed, so they share their left edge with whatever is below. */
export const StatRow = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn("grid grid-cols-2 gap-6 sm:grid-cols-4", className)}>
    {children}
  </div>
);

/** A readout: mono label, pixel numeral, one quiet line. */
export const Stat = ({
  children,
  hint,
  label,
}: {
  children: ReactNode;
  hint?: ReactNode;
  label: string;
}) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <span className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
      {label}
    </span>
    {/* Truncating clips, so leave room on the left for a status dot's ping. */}
    <span className="font-pixel -ml-2 h-8 truncate pl-2 text-3xl leading-8 tabular-nums">
      {children}
    </span>
    {hint ? (
      <span className="text-muted-foreground truncate text-xs">{hint}</span>
    ) : null}
  </div>
);

/** A status dot; `alert` adds the family's radar ping so it is findable at a glance. */
export const Dot = ({
  alert = false,
  className,
}: {
  alert?: boolean;
  className?: string;
}) => (
  <span aria-hidden className="relative inline-flex size-2.5 shrink-0">
    {alert ? (
      <span
        className={cn(
          "absolute inset-0 animate-ping rounded-full opacity-75",
          className
        )}
      />
    ) : null}
    <span className={cn("relative size-full rounded-full", className)} />
  </span>
);
