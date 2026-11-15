import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { Toaster } from "@/components/ui/toast";
import { getThemeFn } from "@/server/functions/theme";

import appCss from "../styles.css?url";

const RootDocument = ({ children }: { children: React.ReactNode }) => {
  const { theme } = Route.useLoaderData();
  return (
    <html className={theme === "dark" ? "dark" : undefined} lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Toaster>{children}</Toaster>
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
  // The theme only changes through the toggle, which invalidates explicitly.
  staleTime: Number.POSITIVE_INFINITY,
});
