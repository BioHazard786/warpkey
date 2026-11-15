import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

import { NotFound } from "@/components/not-found";
import "@/lib/zod-messages";
import { NONCE_HEADER } from "@/server/security-headers";

import { routeTree } from "./routeTree.gen";

// On the client the router reads the nonce back from the <meta property="csp-nonce"> tag.
const getNonce = createIsomorphicFn().server(
  () => getRequestHeader(NONCE_HEADER) || undefined
);

export const getRouter = () =>
  createTanStackRouter({
    defaultNotFoundComponent: NotFound,
    defaultPreload: "intent",
    routeTree,
    scrollRestoration: true,
    ssr: { nonce: getNonce() },
  });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
