import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useState } from "react";

import { ThemeContext } from "@/components/theme-context";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getThemeFn } from "@/server/functions/theme";

import appCss from "../styles.css?url";

const RootDocument = ({ children }: { children: React.ReactNode }) => {
  const { theme: initialTheme } = Route.useLoaderData();
  const [theme, setTheme] = useState(initialTheme);
  return (
    <html className={theme === "dark" ? "dark" : undefined} lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeContext value={{ setTheme, theme }}>
          <Toaster>
            <TooltipProvider>{children}</TooltipProvider>
          </Toaster>
        </ThemeContext>
        <TanStackDevtools
          config={{ position: "bottom-right" }}
          plugins={[
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
};

export const Route = createRootRoute({
  loader: async () => ({ theme: await getThemeFn() }),
  head: () => ({
    links: [
      { href: appCss, rel: "stylesheet" },
      {
        href: "/favicon-96x96.png",
        rel: "icon",
        sizes: "96x96",
        type: "image/png",
      },
      { href: "/favicon.svg", rel: "icon", type: "image/svg+xml" },
      { href: "/favicon.ico", rel: "shortcut icon" },
      {
        href: "/apple-touch-icon.png",
        rel: "apple-touch-icon",
        sizes: "180x180",
      },
      { href: "/site.webmanifest", rel: "manifest" },
    ],
    meta: [
      { charSet: "utf-8" },
      { content: "width=device-width, initial-scale=1", name: "viewport" },
      { title: "Warpkey" },
      { content: "Warpkey", name: "apple-mobile-web-app-title" },
    ],
  }),
  shellComponent: RootDocument,
  // The theme lives in root state after load; the toggle never reloads data.
  staleTime: Number.POSITIVE_INFINITY,
});
