import { createContext } from "react";

import type { Theme } from "@/lib/theme";

interface ThemeState {
  setTheme: (theme: Theme) => void;
  theme: Theme;
}

/** Owned by the root document so every toggle shares one up-to-date value. */
export const ThemeContext = createContext<ThemeState | null>(null);
