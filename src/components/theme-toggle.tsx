import { IconBrightness } from "@tabler/icons-react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { use } from "react";

import { ThemeContext } from "@/components/theme-context";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { notifyError } from "@/lib/errors";
import { setThemeFn } from "@/server/functions/theme";

export const ThemeToggle = () => {
  const state = use(ThemeContext);
  if (!state) {
    throw new Error("ThemeToggle must render inside the root document.");
  }
  const { setTheme, theme } = state;
  const next = theme === "dark" ? "light" : "dark";

  const toggle = async () => {
    // Flip locally first (instant, and a second click flips back); the cookie
    // only matters for the next page load.
    setTheme(next);
    try {
      await setThemeFn({ data: next });
    } catch (error) {
      setTheme(theme);
      notifyError(error);
    }
  };

  // D toggles it from anywhere outside a text field, as in the other warp tools.
  useHotkey("D", toggle, {
    meta: { name: "Toggle theme" },
    requireReset: true,
  });

  const label = `Switch to ${next} mode`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-keyshortcuts="d"
            aria-label={label}
            onClick={toggle}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <IconBrightness />
      </TooltipTrigger>
      <TooltipContent>
        {label} <Kbd>D</Kbd>
      </TooltipContent>
    </Tooltip>
  );
};
