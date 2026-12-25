// SPDX-License-Identifier: GPL-3.0-or-later
// Build Silt Wallet v2 (a Silt-only build of Talisman v3.7.1) as an unpacked Chrome extension.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const extension = join(root, "apps/extension")
const built = resolve(extension, process.env.SILT_BUILD_DIR || "dist", "chrome-mv3")
const marker = "silt-wxt-inventory.json"
const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== "--output")) {
  throw new Error("Usage: npm run build:silt -- [--output DIRECTORY]")
}
const output = args.length ? resolve(args[1]) : built
const environment = {
  ...process.env,
  NOBROWSER: "1",
  BUILD_TYPE: "silt-local",
  COMMIT_SHA_SHORT: "125ff52",
  NODE_OPTIONS: "--max-old-space-size=8192",
  SENTRY_AUTH_TOKEN: "",
  SENTRY_DSN: "",
  POSTHOG_AUTH_TOKEN: "",
}

function run(cwd, argumentList) {
  const program = join(cwd, "node_modules/.bin", argumentList[0])
  execFileSync(program, argumentList.slice(1), { cwd, env: environment, stdio: "inherit" })
}

function inventory(folder) {
  const entries = {}
  function visit(subpath) {
    for (const name of readdirSync(join(folder, subpath)).sort()) {
      const key = join(subpath, name)
      if (key === marker) continue
      const path = join(folder, key)
      const stat = lstatSync(path)
      if (stat.isDirectory()) visit(key)
      else if (stat.isFile())
        entries[key] = createHash("sha256").update(readFileSync(path)).digest("hex")
      else throw new Error(`Unexpected filesystem entry in wallet build: ${key}`)
    }
  }
  visit("")
  return entries
}

if (output !== built && existsSync(output)) {
  if (
    lstatSync(output).isSymbolicLink() ||
    !existsSync(join(output, marker)) ||
    JSON.stringify(inventory(output)) !==
      JSON.stringify(JSON.parse(readFileSync(join(output, marker), "utf8")).files)
  ) {
    throw new Error("Choose a new output directory or an unmodified Silt WXT build")
  }
}
run(extension, ["wxt", "build"])
for (const name of [
  "background.js",
  "onboarding.html",
  "popup.html",
  "dashboard.html",
  "bittensor_core_wasm_bg.wasm",
]) {
  if (!existsSync(join(built, name))) throw new Error(`Missing upstream entrypoint: ${name}`)
}
const manifest = JSON.parse(readFileSync(join(built, "manifest.json"), "utf8"))
// Website access is exactly the dApp bridge (WALLET-DAPP-API.md): two content scripts, on the
// allowed sites only, one of them in the page's world. Anything more fails the build.
const ALLOWED_MATCHES = [
  "https://siltapp.io/*",
  "https://testnet.siltapp.io/*",
  // not Silt Console: a new host here would turn the wallet off on update (Lee, Dec 22)
  // Local development sites only in a developer build (audit W-M2).
  ...(process.env.WXT_SILT_LOCAL_SITES === "1" ? ["http://127.0.0.1/*", "http://localhost/*"] : []),
]
const scripts = manifest.content_scripts ?? []
const same = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort())
const sameSites = (m) => same(m, ALLOWED_MATCHES)
// Permissions exactly these: activeTab (4.5.0, the popup's site bar) and scripting (4.5.1, Silt
// Console's scripts once allowed) show no install warning.
const PERMISSIONS = ["storage", "alarms", "activeTab", "scripting"]
const HOST_PERMISSIONS = ["http://127.0.0.1/*", "http://localhost/*"]
// Silt Console (4.5.1): optional only, asked for one site at a time (CONSOLE_MATCHES in siltDapp.ts)
const CONSOLE_MATCHES = ["https://console.siltapp.io/*", "https://console.testnet.siltapp.io/*"]
if (
  manifest.name !== "Silt Wallet" ||
  manifest.background?.service_worker !== "background.js" ||
  !same(manifest.permissions, PERMISSIONS) ||
  !same(manifest.host_permissions, HOST_PERMISSIONS) ||
  manifest.optional_permissions ||
  !same(manifest.optional_host_permissions, CONSOLE_MATCHES) ||
  manifest.externally_connectable ||
  scripts.length !== 2 ||
  !scripts.every((c) => sameSites(c.matches) && c.run_at === "document_start" && !c.all_frames) ||
  scripts.filter((c) => c.world === "MAIN").length !== 1 ||
  manifest.web_accessible_resources ||
  manifest.key
) {
  throw new Error("Unexpected wallet manifest or website access")
}
cpSync(join(root, "LICENSE"), join(built, "LICENSE"))
cpSync(join(root, "SILT-NOTICE"), join(built, "SILT-NOTICE"))
for (const name of ["SILT-APACHE-2.0", "SILT-OFL-1.1", "THIRD-PARTY-LICENSES.json"]) {
  if (!existsSync(join(built, name))) throw new Error(`Missing Silt wallet notice: ${name}`)
}
// Each bundle's packages, not only the last one's (react is only in the pages').
const licenses = JSON.parse(readFileSync(join(built, "THIRD-PARTY-LICENSES.json"), "utf8"))
for (const name of ["react", "rxjs", "@noble/post-quantum", "@metamask/browser-passworder"]) {
  if (!licenses.some((l) => l.name === name && l.text)) throw new Error(`No licence for ${name}`)
}
writeFileSync(
  join(built, marker),
  `${JSON.stringify(
    {
      upstream: "125ff52b45a3be8d57707cf7980b4ac8f08866f5",
      files: inventory(built),
    },
    null,
    2
  )}\n`
)

if (output !== built) {
  const parent = dirname(output)
  mkdirSync(parent, { recursive: true })
  const staging = mkdtempSync(join(parent, ".silt-wxt-"))
  const next = join(staging, "next"),
    previous = join(staging, "previous")
  try {
    cpSync(built, next, { recursive: true })
    if (existsSync(output)) renameSync(output, previous)
    try {
      renameSync(next, output)
    } catch (error) {
      if (existsSync(previous)) renameSync(previous, output)
      throw error
    }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
console.log("Load unpacked wallet from", output)
