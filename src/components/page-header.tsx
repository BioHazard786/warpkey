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
