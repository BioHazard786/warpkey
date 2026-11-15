import { IconMoodConfused } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { AuthShell } from "@/components/auth-shell";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export const NotFound = () => (
  <AuthShell title="Warpkey">
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconMoodConfused />
        </EmptyMedia>
        <EmptyTitle>Page not found</EmptyTitle>
        <EmptyDescription>
          That page doesn&apos;t exist, or you may not have access to it.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link className={buttonVariants({ variant: "outline" })} to="/">
          Back to projects
        </Link>
      </EmptyContent>
    </Empty>
  </AuthShell>
);
