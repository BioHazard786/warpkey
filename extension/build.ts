import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { build } from "vite";

import { manifest } from "./manifest";
import type { Browser } from "./manifest";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const browsers: Browser[] = ["chrome", "firefox"];

// One version for the Android app and the extension (the release tag is v<VERSION>).
const versionFile = await readFile(here("../VERSION"), "utf-8");
const version = versionFile.trim();

/** Builds dist/chrome and dist/firefox: the same code, a manifest each. */
for (const browser of browsers) {
  const outDir = here(`dist/${browser}`);
  // oxlint-disable-next-line no-await-in-loop -- both write their own folder; sequential keeps the logs readable
  await build({
    build: {
      emptyOutDir: true,
      // Readable output: addons.mozilla.org reviewers read what ships.
      minify: false,
      modulePreload: false,
      outDir,
      rollupOptions: {
        input: {
          background: here("src/background.ts"),
          offscreen: here("src/offscreen.html"),
          popup: here("src/popup.html"),
        },
        output: {
          assetFileNames: "[name][extname]",
          chunkFileNames: "[name].js",
          entryFileNames: "[name].js",
        },
      },
    },
    configFile: false,
    logLevel: "warn",
    publicDir: here("public"),
    root: here("src"),
  });
  // Content scripts can't be modules, so the field icon is one self-contained file.
  // oxlint-disable-next-line no-await-in-loop -- see above
  await build({
    build: {
      emptyOutDir: false,
      lib: {
        entry: here("src/inline.ts"),
        fileName: () => "inline.js",
        formats: ["iife"],
        name: "warpkeyInline",
      },
      minify: false,
      outDir,
    },
    configFile: false,
    logLevel: "warn",
    publicDir: false,
  });
  // oxlint-disable-next-line no-await-in-loop -- see above
  await writeFile(
    `${outDir}/manifest.json`,
    JSON.stringify(manifest(browser, version), null, 2)
  );
  // oxlint-disable-next-line no-console -- build script output
  console.log(`Built ${outDir}`);
}
