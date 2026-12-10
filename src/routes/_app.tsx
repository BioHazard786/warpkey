import {
  IconFolders,
  IconHistory,
  IconInfoCircle,
  IconLogout,
  IconSelector,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouterState,
} from "@tanstack/react-router";

import { GithubIcon } from "@/components/brand-icons";
import { CommandPalette } from "@/components/command-palette";
import { REPO_URL } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";
import { userCodeFrom } from "@/lib/device-link";
import { hasRole } from "@/lib/roles";
import { getCurrentUser, getPublicConfig } from "@/server/functions/session";
import type { SessionActor } from "@/server/session";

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

// Grouped and tinted like the other warp tools' sidebars.
const NAV = [
  {
    group: "Vault",
    items: [{ admin: false, icon: IconFolders, label: "Projects", to: "/" }],
    tint: "text-chart-1",
  },
  {
    group: "Workspace",
    items: [
      { admin: true, icon: IconUsers, label: "Members", to: "/members" },
      { admin: true, icon: IconHistory, label: "Audit log", to: "/audit" },
    ],
    tint: "text-chart-3",
  },
] as const;

const isActive = (path: string, to: string) =>
  to === "/"
    ? path === "/" || path.startsWith("/projects")
    : path.startsWith(to);

/** Pixel wordmark with a live dot; hides when the sidebar collapses to icons. */
const Wordmark = () => (
  <Link
    className="flex items-center gap-2.5 px-2 py-1.5 group-data-[collapsible=icon]:hidden"
    to="/"
  >
    <span aria-hidden className="relative inline-flex size-2">
      <span className="bg-up absolute inset-0 animate-ping rounded-full opacity-60" />
      <span className="bg-up relative size-full rounded-full" />
    </span>
    <span className="font-pixel text-lg leading-none tracking-wide">
      warpkey
    </span>
  </Link>
);

const NavMenu = ({ isAdmin }: { isAdmin: boolean }) => {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { setOpenMobile } = useSidebar();
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((n) => isAdmin || !n.admin),
  })).filter((g) => g.items.length > 0);
  return (
    <>
      {groups.map((g) => (
        <SidebarGroup key={g.group}>
          <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
          <SidebarMenu>
            {g.items.map((n) => (
              <SidebarMenuItem key={n.to}>
                <SidebarMenuButton
                  isActive={isActive(path, n.to)}
                  render={
                    <Link onClick={() => setOpenMobile(false)} to={n.to} />
                  }
                  tooltip={n.label}
                >
                  <n.icon className={g.tint} />
                  <span>{n.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
};

const UserMenu = ({ user }: { user: SessionActor }) => (
  <SidebarMenu>
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
          <UserAvatar className="size-8" user={user} />
          <span className="grid flex-1 text-left leading-tight">
            <span className="truncate font-medium">{user.name}</span>
            <span className="text-muted-foreground truncate text-xs">
              {user.email}
            </span>
          </span>
          <IconSelector className="ml-auto" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56" side="top">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <span className="flex items-center gap-2">
                <UserAvatar className="size-6" user={user} />
                <span className="truncate">{user.email}</span>
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem render={<Link to="/settings" />}>
              <IconSettings />
              Settings
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/about" />}>
              <IconInfoCircle />
              About
            </DropdownMenuItem>
            <DropdownMenuItem onClick={signOut}>
              <IconLogout />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  </SidebarMenu>
);

const GithubLink = () => (
  <Tooltip>
    <TooltipTrigger
      render={
        <a
          aria-label="Warpkey on GitHub"
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
          href={REPO_URL}
          rel="noopener noreferrer"
          target="_blank"
        />
      }
    >
      <GithubIcon />
    </TooltipTrigger>
    <TooltipContent>Open source on GitHub</TooltipContent>
  </Tooltip>
);

const AppLayout = () => {
  const { user } = Route.useRouteContext();
  const isLoading = useRouterState({ select: (s) => s.isLoading });
  const isAdmin = hasRole(user.role, "admin");

  return (
    <SidebarProvider>
      {isLoading ? (
        <div
          aria-hidden="true"
          className="bg-primary fixed inset-x-0 top-0 z-100 h-0.5 animate-pulse"
        />
      ) : null}
      <Sidebar collapsible="icon" variant="inset">
        <SidebarHeader>
          <Wordmark />
        </SidebarHeader>
        <SidebarContent>
          <NavMenu isAdmin={isAdmin} />
        </SidebarContent>
        <SidebarFooter>
          <UserMenu user={user} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      {/* The panel keeps its height and scrolls inside, so all four corners stay rounded. */}
      <SidebarInset className="min-w-0 md:h-[calc(100svh-1rem)] md:overflow-hidden print:h-auto print:overflow-visible">
        <header className="bg-background/90 sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b px-4 backdrop-blur print:hidden">
          <SidebarTrigger />
          <Separator className="mr-1 h-4 self-center!" orientation="vertical" />
          <CommandPalette isAdmin={isAdmin} />
          <div className="ml-auto flex items-center gap-1">
            <GithubLink />
            <ThemeToggle />
          </div>
        </header>
        <div
          className="flex-1 scrollbar-thin md:overflow-y-auto print:overflow-visible"
          data-scroll-restoration-id="app"
          id="app-scroll"
        >
          <div className="mx-auto flex w-full max-w-5xl flex-col px-4 pt-10 pb-16 sm:px-8">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    const inBrowser = typeof window !== "undefined";
    if (inBrowser && cachedUser && Date.now() - cachedUser.at < USER_TTL_MS) {
      return { user: cachedUser.user };
    }
    const user = await getCurrentUser();
    if (!user) {
      cachedUser = null;
      const config = await getPublicConfig();
      if (config.needsSetup) {
        throw redirect({ to: "/setup" });
      }
      throw redirect({
        search: {
          // An "Approve from web" link has to survive signing in first.
          device:
            location.pathname === "/device"
              ? userCodeFrom(
                  (location.search as { user_code?: string }).user_code
                )
              : undefined,
        },
        to: "/login",
      });
    }
    // Until the sign-in policy is met, only the pages that can meet it open.
    if (
      user.strongAuthRequired &&
      !["/settings", "/welcome"].includes(location.pathname)
    ) {
      throw redirect({ to: "/settings" });
    }
    // Never cache on the server: module state is shared between requests there.
    // Nor while the policy is unmet, so enrolling takes effect at once.
    if (inBrowser && !user.strongAuthRequired) {
      cachedUser = { at: Date.now(), user };
    }
    return { user };
  },
  component: AppLayout,
});
