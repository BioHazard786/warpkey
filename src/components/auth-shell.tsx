import type { ReactNode } from "react";

import { AsciiLogo } from "@/components/ascii-logo";
import { SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardFooter } from "@/components/ui/card";

/**
 * The family's auth layout: ASCII wordmark, serif title, one card, footer.
 * `bare` drops the card, for a notice that brings its own dashed frame (EmptyState).
 */
export const AuthShell = ({
  bare = false,
  children,
  description,
  footer,
  title,
}: {
  bare?: boolean;
  children: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  title: string;
}) => (
  <main className="relative flex min-h-svh flex-col items-center justify-center gap-8 px-4 py-16">
    <div className="absolute top-4 right-4">
      <ThemeToggle />
    </div>
    <AsciiLogo className="max-w-xl" />
    <div className="flex w-full max-w-sm flex-col gap-5">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="font-serif text-2xl tracking-tight text-balance">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground text-sm text-pretty">
            {description}
          </p>
        ) : null}
      </div>
      {bare ? (
        children
      ) : (
        <Card>
          <CardContent>{children}</CardContent>
          {footer ? <CardFooter>{footer}</CardFooter> : null}
        </Card>
      )}
      <SiteFooter />
    </div>
  </main>
);
