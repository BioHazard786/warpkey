import { IconLogout, IconSettings } from "@tabler/icons-react";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router";

import { CommandPalette } from "@/components/command-palette";
import { MobileMenu } from "@/components/mobile-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";
import { hasRole } from "@/lib/roles";
import { getCurrentUser, getPublicConfig } from "@/server/functions/session";
import type { SessionActor } from "@/server/session";

// Real links (not role=button) styled like ghost buttons.
const navLink = buttonVariants({ size: "sm", variant: "ghost" });

const USER_TTL_MS = 60_000;
// shortcut: the browser reuses the signed-in user for 60s so navigation doesn't
// wait on a server round trip each time; server functions still check the session
// on every call. Upgrade if a revoked session must lock the UI instantly.
let cachedUser: { at: number; user: SessionActor } | null = null;

const signOut = async () => {
  await authClient.signOut();
  // A full load clears the cached user and any secrets still held in memory.
  window.location.assign("/login");
};

const AppLayout = () => {
  const { user } = Route.useRouteContext();
  const isLoading = useRouterState({ select: (s) => s.isLoading });

  return (
    <div className="flex min-h-svh flex-col">
      {isLoading ? (
        <div
          aria-hidden="true"
          className="bg-primary fixed inset-x-0 top-0 z-100 h-0.5 animate-pulse"
        />
      ) : null}
      <header className="flex h-12 items-center gap-2 border-b px-3 sm:gap-4 sm:px-4">
        <Link className="shrink-0 font-semibold" to="/">
          Warpkey
        </Link>
        <nav className="hidden min-w-0 flex-1 items-center gap-1 sm:flex">
          <Link className={navLink} to="/">
            Projects
          </Link>
          {hasRole(user.role, "admin") ? (
            <>
              <Link className={navLink} to="/members">
                Members
              </Link>
              <Link className={navLink} to="/audit">
                Audit log
              </Link>
            </>
          ) : null}
        </nav>
        <div className="ml-auto flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
          <CommandPalette isAdmin={hasRole(user.role, "admin")} />
          {/* Below sm the nav, theme and account options live in a sheet. */}
          <MobileMenu
            isAdmin={hasRole(user.role, "admin")}
            onSignOut={signOut}
            user={user}
          />
          <div className="hidden items-center gap-2 sm:flex">
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button className="shrink-0" size="icon" variant="ghost" />
                }
              >
                <UserAvatar user={user} />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-40 max-w-[calc(100vw-1rem)]"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <span className="block truncate" title={user.name}>
                      {user.name}
                    </span>
                    <span
                      className="text-muted-foreground block truncate font-normal"
                      title={user.email}
                    >
                      {user.email}
                    </span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem render={<Link to="/settings" />}>
                    <IconSettings />
                    Settings
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={signOut}>
                    <IconLogout />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="flex-1 p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
};

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    const inBrowser = typeof window !== "undefined";
    if (inBrowser && cachedUser && Date.now() - cachedUser.at < USER_TTL_MS) {
      return { user: cachedUser.user };
    }
    const user = await getCurrentUser();
    if (!user) {
      cachedUser = null;
      const config = await getPublicConfig();
      throw redirect({ to: config.needsSetup ? "/setup" : "/login" });
    }
    // Never cache on the server: module state is shared between requests there.
    if (inBrowser) {
      cachedUser = { at: Date.now(), user };
    }
    return { user };
  },
  component: AppLayout,
});
