import { cn } from "cn";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

/**
 * Marks the sign-in method this browser used last: a hairline outline around
 * the button and a mono tag over its top-right corner, like the family's labels.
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
      active && "outline-ring rounded-lg outline-1 outline-offset-2"
    )}
  >
    {children}
    {active ? (
      <Badge
        className="bg-card text-muted-foreground pointer-events-none absolute -top-2.5 right-1 z-10 font-mono"
        variant="outline"
      >
        last used
      </Badge>
    ) : null}
  </div>
);
