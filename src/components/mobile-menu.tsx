import {
  IconFolders,
  IconHistory,
  IconLogout,
  IconMenu2,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { UserAvatar } from "@/components/user-avatar";
import type { SessionActor } from "@/server/session";

// Same ghost-button look as the desktop nav, stretched to a full-width row.
const row = buttonVariants({ className: "justify-start", variant: "ghost" });

interface Props {
  isAdmin: boolean;
  onSignOut: () => void;
  user: SessionActor;
}

/** Phone-sized replacement for the header's nav, theme toggle and account menu. */
export const MobileMenu = ({ isAdmin, onSignOut, user }: Props) => {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger
        render={
          <Button
            aria-label="Open menu"
            className="sm:hidden"
            size="icon"
            variant="ghost"
          />
        }
      >
        <IconMenu2 />
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-72 data-[side=right]:max-w-[85vw]">
        <SheetHeader>
          <SheetTitle>Menu</SheetTitle>
          <SheetDescription className="sr-only">
            Navigation and account options
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-3 px-4">
            <UserAvatar user={user} />
            <div className="min-w-0">
              <div className="truncate font-medium">{user.name}</div>
              <div className="text-muted-foreground truncate">{user.email}</div>
            </div>
          </div>
          <Separator />
          <nav className="flex flex-col gap-1 px-2">
            <Link className={row} onClick={close} to="/">
              <IconFolders data-icon="inline-start" />
              Projects
            </Link>
            {isAdmin ? (
              <>
                <Link className={row} onClick={close} to="/members">
                  <IconUsers data-icon="inline-start" />
                  Members
                </Link>
                <Link className={row} onClick={close} to="/audit">
                  <IconHistory data-icon="inline-start" />
                  Audit log
                </Link>
              </>
            ) : null}
          </nav>
          <Separator />
          <div className="flex flex-col gap-1 px-2">
            <Link className={row} onClick={close} to="/settings">
              <IconSettings data-icon="inline-start" />
              Settings
            </Link>
            <ThemeToggle withLabel />
            <Button
              className="justify-start"
              onClick={() => {
                close();
                onSignOut();
              }}
              variant="ghost"
            >
              <IconLogout data-icon="inline-start" />
              Sign out
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
