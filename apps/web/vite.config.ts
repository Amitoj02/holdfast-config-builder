import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/**
 * People type passwords into this page. With these rules the browser refuses the usual ways in which
 * a program on the page could send something to another site in the background: requests, sockets,
 * pictures, videos, fonts, style sheets, scripts, frames and forms. There are more ways than that.
 * Chrome still opens a peer connection, and every browser opens another address, which can carry
 * something along.
 */
const RULES = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  // The style sheet of the editor draws one of its icons itself.
  "img-src 'self' data:",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: RULES },
        injectTo: "head-prepend",
      },
    ],
  };
}

/** The licenses of everything that the built page brings along. */
function licenses(): Plugin {
  return {
    name: "licenses",
    apply: "build",
    generateBundle() {
      const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
      const source = `${read("../../LICENSE")}\n${read("../../packages/holdfast-config-builder/THIRD_PARTY_NOTICES.md")}`;
      this.emitFile({ type: "asset", fileName: "licenses.txt", source });
    },
  };
}

const source = (path: string) =>
  fileURLToPath(new URL(`../../packages/holdfast-config-builder/src/${path}`, import.meta.url));

export default defineConfig(({ command }) => ({
  // Relative addresses, so that the built page works in any folder of any server.
  base: "./",
  plugins: [react(), contentSecurityPolicy(), licenses()],
  resolve: {
    // `npm run dev` uses the source of the package, so that a change shows at once. The built page
    // uses the package as anybody else would get it.
    alias:
      command === "serve"
        ? [
            {
              find: /^holdfast-config-builder\/style\.css$/,
              replacement: source("react/styles/index.css"),
            },
            { find: /^holdfast-config-builder\/core$/, replacement: source("core/index.ts") },
            { find: /^holdfast-config-builder$/, replacement: source("index.ts") },
          ]
        : [],
    dedupe: ["react", "react-dom"],
  },
  build: {
    target: "es2022",
    // The replacement for old browsers would open connections, which the page doesn't allow.
    modulePreload: { polyfill: false },
  },
  test: { include: ["test/**/*.test.{ts,tsx}"] },
}));
