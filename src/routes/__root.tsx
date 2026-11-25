import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useState } from "react";

import { ThemeContext } from "@/components/theme-toggle";
import { Toaster } from "@/components/ui/toast";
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
          <Toaster>{children}</Toaster>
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
  head: () => ({
    links: [{ href: appCss, rel: "stylesheet" }],
    meta: [
      { charSet: "utf-8" },
      { content: "width=device-width, initial-scale=1", name: "viewport" },
      { title: "Warpkey" },
    ],
  }),
  loader: async () => ({ theme: await getThemeFn() }),
  shellComponent: RootDocument,
  // The theme lives in root state after load; the toggle never reloads data.
  staleTime: Number.POSITIVE_INFINITY,
});
