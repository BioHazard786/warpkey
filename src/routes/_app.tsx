import { IconLogout, IconSettings } from "@tabler/icons-react";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouter,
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

// Real links (not role=button) styled like ghost buttons.
const navLink = buttonVariants({ size: "sm", variant: "ghost" });

const AppLayout = () => {
  const { user } = Route.useRouteContext();
  const router = useRouter();

  const signOut = async () => {
    await authClient.signOut();
    await router.invalidate();
    await router.navigate({ to: "/login" });
  };

  return (
    <div className="flex min-h-svh flex-col">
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
        <div className="ml-auto flex items-center gap-2">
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
    const user = await getCurrentUser();
    if (!user) {
      const config = await getPublicConfig();
      throw redirect({ to: config.needsSetup ? "/setup" : "/login" });
    }
    return { user };
  },
  component: AppLayout,
});
