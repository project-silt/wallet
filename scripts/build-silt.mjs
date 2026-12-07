// SPDX-License-Identifier: GPL-3.0-or-later
// Build the complete Talisman WXT application for the Silt localnet.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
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
      else throw new Error("Unexpected filesystem entry in wallet build: " + key)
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
if (!existsSync(join(root, ".papi/descriptors/dist/index.js"))) run(root, ["papi"])
run(extension, ["wxt", "build"])
for (const name of [
  "background.js",
  "onboarding.html",
  "popup.html",
  "dashboard.html",
  "support.html",
]) {
  if (!existsSync(join(built, name))) throw new Error("Missing upstream entrypoint: " + name)
}
if (environment.SILT_MAINNET_RPC || environment.SILT_TESTNET_RPC) {
  for (const name of ["worker.js", "client.wasm", "wasm_exec.js", "GO-LICENSE.txt", "WEBSOCKET-LICENSE.txt"]) {
    if (!existsSync(join(built, "silt-pq", name))) throw new Error("Missing wallet transport asset: " + name)
  }
}
const manifest = JSON.parse(readFileSync(join(built, "manifest.json"), "utf8"))
if (
  manifest.name !== "Silt Wallet" ||
  manifest.background?.service_worker !== "background.js" ||
  manifest.content_scripts ||
  manifest.web_accessible_resources ||
  manifest.key
) {
  throw new Error("Unexpected wallet manifest or website access")
}
cpSync(join(root, "LICENSE"), join(built, "LICENSE"))
cpSync(join(root, "SILT-NOTICE"), join(built, "SILT-NOTICE"))
for (const name of ["SILT-APACHE-2.0", "SILT-CHAIN-NOTICE", "SILT-CRYPTO-LICENSES.txt", "THIRD-PARTY-LICENSES.json", "SILT-PACKAGE-NOTICES.txt"]) {
  if (!existsSync(join(built, name))) throw new Error("Missing Silt wallet notice: " + name)
}
execFileSync(process.execPath, [join(root, "scripts/check-silt-sanitizer.mjs"), built, "--expect-absent"], { stdio: "inherit" })
writeFileSync(
  join(built, marker),
  JSON.stringify(
    {
      upstream: "125ff52b45a3be8d57707cf7980b4ac8f08866f5",
      files: inventory(built),
    },
    null,
    2
  ) + "\n"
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
