import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import drizzle from "ultracite/oxlint/drizzle";
import react from "ultracite/oxlint/react";
import shadcn from "ultracite/oxlint/shadcn";
import tanstack from "ultracite/oxlint/tanstack";
import vitest from "ultracite/oxlint/vitest";

export default defineConfig({
  env: core.env,
  extends: [core, react, tanstack, vitest, drizzle, shadcn],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    ".agents/**",
    ".claude/**",
    "drizzle/**",
    "src/components/ui/**",
    "src/db/auth-schema.ts",
    "src/hooks/use-highlighted-code.ts",
    "src/lib/highlighter.tsx",
    "src/routeTree.gen.ts",
    "worker-configuration.d.ts",
  ],
  jsPlugins: shadcn.jsPlugins,
  rules: {
    // Beyond layout classes, components may take a monospace font (keys, links)
    // and a bottom divider (e.g. an InputGroupAddon above a textarea).
    "shadcn/no-restyle": [
      "error",
      {
        allow: [
          "layout",
          "font-mono",
          "border-b",
          "rounded-sm",
          "rounded-none",
        ],
      },
    ],
  },
});
