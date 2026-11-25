import { IconBrightness } from "@tabler/icons-react";
import { createContext, use } from "react";

import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import type { Theme } from "@/lib/theme";
import { setThemeFn } from "@/server/functions/theme";

interface ThemeState {
  setTheme: (theme: Theme) => void;
  theme: Theme;
}

/** Owned by the root document so every toggle shares one up-to-date value. */
export const ThemeContext = createContext<ThemeState | null>(null);

export const ThemeToggle = ({ withLabel = false }: { withLabel?: boolean }) => {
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

  const label = `Switch to ${next} mode`;
  if (withLabel) {
    return (
      <Button className="justify-start" onClick={toggle} variant="ghost">
        <IconBrightness data-icon="inline-start" />
        {label}
      </Button>
    );
  }
  return (
    <Button aria-label={label} onClick={toggle} size="icon" variant="ghost">
      <IconBrightness />
    </Button>
  );
};
