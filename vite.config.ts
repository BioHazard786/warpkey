import { existsSync, readFileSync } from "node:fs";

import { cloudflare } from "@cloudflare/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// A tunnel to the dev server (BETTER_AUTH_URL in .dev.vars) arrives under its own host, which Vite rejects unless allowed.
const authUrl = existsSync(".dev.vars")
  ? readFileSync(".dev.vars", "utf-8").match(/^BETTER_AUTH_URL=(?<url>\S+)/mu)
      ?.groups?.url
  : undefined;

const config = defineConfig({
  server: {
    allowedHosts: authUrl ? [new URL(authUrl).hostname] : [],
    // Once tunnelled, the dev server is public: keep Vite's defaults (this list replaces them) and add this repo's secrets.
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        ".yarnrc.yml",
        "**/.git/**",
        ".dev.vars*",
        "**/*.jks",
        "**/*.keystore",
        "**/local.properties",
        ".wrangler/**",
      ],
    },
  },
  plugins: [
    devtools(),
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  resolve: { tsconfigPaths: true },
});

export default config;
