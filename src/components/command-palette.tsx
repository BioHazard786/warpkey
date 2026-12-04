import {
  IconFolder,
  IconKey,
  IconSearch,
  IconSettings,
  IconShieldLock,
  IconUsers,
} from "@tabler/icons-react";
import { useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import { ClientOnly, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { TYPE_META } from "@/lib/credential-labels";
import { notifyError } from "@/lib/errors";
import { paletteFilter } from "@/lib/palette-filter";
import { searchIndexFn } from "@/server/functions/vault";

export type SearchIndex = Awaited<ReturnType<typeof searchIndexFn>>;

const SEARCH_HOTKEY = "Mod+K";

/** Client-only: the server can't see the user's OS, so it would render a wrong label. */
const ShortcutLabel = () => {
  const formatForDisplay = useFormatForDisplay();
  return <Kbd>{formatForDisplay(SEARCH_HOTKEY)}</Kbd>;
};

export const CommandPalette = ({ isAdmin }: { isAdmin: boolean }) => {
  const navigate = useNavigate();
  const loadIndex = useServerFn(searchIndexFn);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<SearchIndex | null>(null);

  const changeOpen = async (next: boolean) => {
    setOpen(next);
    if (!next) {
      return;
    }
    // Fetched on every open (not on page load), so it is always current and
    // a failure here can never break the rest of the app.
    try {
      setIndex(await loadIndex());
    } catch (error) {
      notifyError(error);
    }
  };
  useHotkey(SEARCH_HOTKEY, () => changeOpen(!open), {
    meta: { name: "Search" },
  });

  const go = (action: () => unknown) => {
    setOpen(false);
    action();
  };

  return (
    <>
      <Button
        aria-label="Search"
        className="min-w-0 flex-1 justify-start sm:w-64 sm:flex-none"
        onClick={() => changeOpen(true)}
        size="sm"
        variant="outline"
      >
        <IconSearch data-icon="inline-start" />
        <span className="text-muted-foreground truncate">
          Search or jump to…
        </span>
        <span className="ml-auto hidden sm:inline">
          <ClientOnly fallback={<Kbd>Ctrl+K</Kbd>}>
            <ShortcutLabel />
          </ClientOnly>
        </span>
      </Button>

      <CommandDialog
        description="Find a project or credential, or jump to a page."
        onOpenChange={changeOpen}
        open={open}
        title="Search"
      >
        <Command filter={paletteFilter}>
          <CommandInput placeholder="Search projects and credentials…" />
          <CommandList>
            <CommandEmpty>Nothing found.</CommandEmpty>
            {index ? null : (
              <p className="text-muted-foreground px-2 py-2 text-xs">
                Loading projects and credentials…
              </p>
            )}
            <CommandGroup heading="Go to">
              <CommandItem
                keywords={["projects", "home"]}
                onSelect={() => go(() => navigate({ to: "/" }))}
                value="nav-projects"
              >
                <IconFolder />
                Projects
              </CommandItem>
              {isAdmin ? (
                <>
                  <CommandItem
                    keywords={["members", "invite", "team"]}
                    onSelect={() => go(() => navigate({ to: "/members" }))}
                    value="nav-members"
                  >
                    <IconUsers />
                    Members
                  </CommandItem>
                  <CommandItem
                    keywords={["audit", "log", "activity"]}
                    onSelect={() => go(() => navigate({ to: "/audit" }))}
                    value="nav-audit"
                  >
                    <IconShieldLock />
                    Audit log
                  </CommandItem>
                </>
              ) : null}
              <CommandItem
                keywords={["settings", "sessions", "account"]}
                onSelect={() => go(() => navigate({ to: "/settings" }))}
                value="nav-settings"
              >
                <IconSettings />
                Settings
              </CommandItem>
            </CommandGroup>

            {index && index.projects.length > 0 ? (
              <CommandGroup heading="Projects">
                {index.projects.map((p) => (
                  <CommandItem
                    keywords={[p.name, p.clientName ?? "", "project"]}
                    key={p.id}
                    onSelect={() =>
                      go(() =>
                        navigate({
                          params: { projectId: p.id },
                          to: "/projects/$projectId",
                        })
                      )
                    }
                    value={`project-${p.id}`}
                  >
                    <IconFolder />
                    <span>{p.name}</span>
                    <span className="text-muted-foreground">
                      {p.clientName}
                      {p.archived ? " · archived" : ""}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}

            {index && index.credentials.length > 0 ? (
              <CommandGroup heading="Credentials">
                {index.credentials.map((c) => (
                  <CommandItem
                    keywords={[
                      c.title,
                      c.projectName,
                      c.username ?? "",
                      c.url ?? "",
                      TYPE_META[c.type].label,
                      ...c.tags,
                    ]}
                    key={c.id}
                    onSelect={() =>
                      go(() =>
                        navigate({
                          params: { projectId: c.projectId },
                          search: { credential: c.id },
                          to: "/projects/$projectId",
                        })
                      )
                    }
                    value={`credential-${c.id}`}
                  >
                    <IconKey />
                    <span>{c.title}</span>
                    <span className="text-muted-foreground">
                      {c.projectName}
                      {c.username ? ` · ${c.username}` : ""}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
};
