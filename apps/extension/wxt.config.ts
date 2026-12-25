// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet v2 build. Adapted from Talisman Wallet v3.7.1's WXT config (GPL-3.0-or-later):
// Sentry, analytics, translations download, Firefox store reproducibility and the multi-chain
// package aliases were removed.
import { resolve } from "node:path"
import replace from "@rollup/plugin-replace"
import react from "@vitejs/plugin-react"
import type { Alias, Plugin } from "vite"
import { nodePolyfills } from "vite-plugin-node-polyfills"
import svgr from "vite-plugin-svgr"
import type { WxtViteConfig } from "wxt"
import { defineConfig } from "wxt"
import { siltBundleInventory } from "./scripts/siltBundleInventory"
import { siltLicenses } from "./scripts/siltLicenses"

const pkg = require("./package.json")
const packagesDir = resolve(__dirname, "../../packages")

const ENV = (isDev: boolean) => ({
  "process.env.VERSION": JSON.stringify(pkg.version),
  "process.env.EXTENSION_PREFIX": JSON.stringify("talisman"),
  "process.env['EXTENSION_PREFIX']": JSON.stringify("talisman"),
  "process.env.NODE_DEBUG": JSON.stringify(""),
  "process.env.BUILD": JSON.stringify(isDev ? "dev" : "production"),
  "process.env.SUPPORTED_LANGUAGES": JSON.stringify(""),
})

const licenses = siltLicenses()

export default defineConfig({
  srcDir: ".",
  entrypointsDir: "entrypoints",
  publicDir: "public",
  outDir: process.env.SILT_BUILD_DIR || "dist",
  manifestVersion: 3,

  hooks: {
    "build:done": (wxt) => licenses.write(wxt.config.outDir),
    // The licence and notices go into every build and store zip, not only build-silt.mjs's.
    "build:publicAssets": (_wxt, files) => {
      for (const name of ["LICENSE", "SILT-NOTICE"])
        files.push({ absoluteSrc: resolve(__dirname, "../..", name), relativeDest: name })
    },
    "build:manifestGenerated": (_wxt, manifest) => {
      if (manifest.action) manifest.action.default_popup = "popup.html?embedded#/"
      if (_wxt.config.browser === "chrome") manifest.version_name = pkg.version
    },
  },

  webExt: { disabled: true },

  // Release packages (plan task D9): scripts/release-silt.mjs. The sources zip, for
  // Firefox's source review, is made there from the commit; the one WXT makes is replaced.
  zip: {
    artifactTemplate: "silt-wallet-{{packageVersion}}-{{browser}}.zip",
    sourcesTemplate: "silt-wallet-{{packageVersion}}-sources.zip",
    sourcesRoot: resolve(__dirname, "../.."),
    excludeSources: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.output/**",
      "**/.wxt/**",
      "**/.git/**",
      "rehearsal/.chrome-profile*/**",
      "rehearsal/screenshots*/**",
      "release/**",
    ],
  },

  manifest: ({ browser }) => ({
    name: "Silt Wallet",
    description: "Silt accounts: SILT and subnet tokens, staking and the order book.",
    author: "Silt contributors",
    // activeTab (4.5.0): when the person opens the popup, it may read the open tab's address, for the
    // site bar. No install warning, unlike Talisman's "tabs" (all tabs, "Read your browsing history").
    // scripting (4.5.1): the wallet's two content scripts are registered on a Silt Console site only
    // after the person allows that site. No install warning and no site access of its own.
    permissions: ["storage", "alarms", "activeTab", "scripting"],
    host_permissions: ["http://127.0.0.1/*", "http://localhost/*"],
    // Silt Console (4.5.1), never granted at install or update: asked for from the site bar, one
    // site at a time (CONSOLE_MATCHES in src/common/siltDapp.ts; the build checks they're equal).
    optional_host_permissions: [
      "https://console.siltapp.io/*",
      "https://console.testnet.siltapp.io/*",
    ],
    icons: {
      16: "/favicon16x16-prod.png",
      32: "/favicon32x32-prod.png",
      48: "/favicon48x48-prod.png",
      128: "/favicon128x128-prod.png",
    },
    action: { default_title: "Silt Wallet", default_popup: "popup.html?embedded#/" },
    options_ui: { page: "dashboard.html#/settings", open_in_tab: true },
    // Wallet pages connect only to the node and history API the user sets in Settings.
    content_security_policy: {
      extension_pages: [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "object-src 'none'",
        "connect-src 'self' wss: https: ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*",
        "img-src 'self' data: blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "worker-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; "),
    },
    ...(browser === "firefox"
      ? {
          // Firefox 140 is the first that shows data_collection_permissions when installing; older
          // ones would need a consent screen of our own. Mozilla counts anything sent outside the
          // browser, and the wallet sends account addresses and transactions to the Silt node and
          // siltapp's history service (PRIVACY.md), which is "financial" in its list. The add-on
          // id is permanent once the add-on is listed on addons.mozilla.org.
          browser_specific_settings: {
            gecko: {
              id: "wallet@siltnetwork.org",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["financialAndPaymentInfo"] },
            },
          },
        }
      : { minimum_chrome_version: "121" }),
  }),

  vite: ({ mode }) => {
    const isDev = mode === "development"
    const aliases: Alias[] = [
      { find: "@common", replacement: resolve(__dirname, "src/common") },
      { find: "@core", replacement: resolve(__dirname, "src/core") },
      { find: "@ui", replacement: resolve(__dirname, "src/ui") },
      { find: "@talismn/balances", replacement: resolve(packagesDir, "balances/src") },
      {
        find: "@talismn/chaindata-provider",
        replacement: resolve(packagesDir, "chaindata-provider/src"),
      },
      { find: "@talismn/orb", replacement: resolve(packagesDir, "orb/src") },
      { find: "@talismn/token-rates", replacement: resolve(packagesDir, "token-rates/src") },
      { find: "@talismn/crypto", replacement: resolve(packagesDir, "crypto/src") },
      { find: "@talismn/keyring", replacement: resolve(packagesDir, "keyring/src") },
      { find: "@talismn/util", replacement: resolve(packagesDir, "util/src") },
      { find: "@talismn/icons", replacement: resolve(packagesDir, "icons/src") },
    ]
    return {
      plugins: [
        siltBundleInventory(process.env.SILT_BUNDLE_AUDIT_DIR),
        licenses.plugin(),
        replace({ preventAssignment: true, values: ENV(isDev) }),
        nodePolyfills({
          include: ["buffer", "crypto", "stream", "util", "process"],
          overrides: { crypto: resolve(__dirname, "src/common/siltBrowserCrypto.ts") },
          globals: { Buffer: true, global: true, process: true },
        }),
        react(),
        svgr({
          include: "**/*.svg",
          svgrOptions: { exportType: "named", namedExport: "ReactComponent" },
        }),
      ] as Plugin[],
      resolve: { alias: aliases },
      define: { ...ENV(isDev) },
      build: {
        target: "esnext",
        sourcemap: isDev,
        minify: "esbuild",
        chunkSizeWarningLimit: 3500,
        rollupOptions: {
          preserveEntrySignatures: "strict",
          output: {
            chunkFileNames: "chunks/[name]-[hash].js",
            entryFileNames: "[name].js",
            assetFileNames: "assets/[name]-[hash][extname]",
            hashCharacters: "hex",
            banner: (chunk) =>
              chunk.name === "background"
                ? `if (typeof document === "undefined") { globalThis.document = { baseURI: self.location.href, currentScript: null, addEventListener: () => {}, removeEventListener: () => {} }; }`
                : "",
          },
        },
      },
    } as WxtViteConfig
  },
})
