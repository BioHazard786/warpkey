export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "theme";

/** The cookie is user-controlled, so anything unexpected means the default. */
export const parseTheme = (value: unknown): Theme =>
  THEMES.find((theme) => theme === value) ?? "light";
