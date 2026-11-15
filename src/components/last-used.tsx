import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * Marks the sign-in method this browser used last: a subtle outline around the
 * button and a small pill floating over its top-right corner.
 */
export const LastUsedFrame = ({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) => (
  <div
    className={cn(
      "relative",
      active && "outline-foreground/20 outline-1 outline-offset-2"
    )}
  >
    {children}
    {active ? (
      <div className="bg-popover pointer-events-none absolute -top-2 -right-3 z-10 inline-flex rounded-full shadow-sm">
        {/* oxlint-disable-next-line shadcn/no-arbitrary-values */}
        <span className="bg-card text-primary dark:text-primary-foreground border-primary inline-flex items-center justify-center gap-1 rounded-full border px-[5.5px] py-[3px] text-[9px] leading-none font-medium tracking-[0.07em] whitespace-nowrap uppercase">
          Last used
        </span>
      </div>
    ) : null}
  </div>
);
