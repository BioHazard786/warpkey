import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";

import { parseTheme, THEME_COOKIE, THEMES } from "@/lib/theme";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// A cookie (not localStorage) so the server can render the right theme on first paint.
export const getThemeFn = createServerFn({ method: "GET" }).handler(() =>
  parseTheme(getCookie(THEME_COOKIE))
);

export const setThemeFn = createServerFn({ method: "POST" })
  .validator(z.enum(THEMES))
  .handler(({ data }) => {
    setCookie(THEME_COOKIE, data, {
      maxAge: ONE_YEAR_SECONDS,
      path: "/",
      sameSite: "lax",
    });
    return data;
  });
