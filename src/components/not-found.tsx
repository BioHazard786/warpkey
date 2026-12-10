import { IconMoodConfused } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { AuthShell } from "@/components/auth-shell";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";

export const NotFound = () => (
  <AuthShell bare title="Warpkey">
    <EmptyState
      description="That page doesn't exist, or you may not have access to it."
      icon={<IconMoodConfused />}
      title="Page not found"
    >
      <Link className={buttonVariants({ variant: "outline" })} to="/">
        Back to projects
      </Link>
    </EmptyState>
  </AuthShell>
);
