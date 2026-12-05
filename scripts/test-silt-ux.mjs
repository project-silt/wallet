import { spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const root = fileURLToPath(new URL("../", import.meta.url))
const extension = resolve(process.argv[2] || process.env.SILT_EXTENSION || "apps/extension/dist/chrome-mv3")
const output = process.env.SILT_AUDIT_OUTPUT && resolve(process.env.SILT_AUDIT_OUTPUT)
if (output) mkdirSync(output, { recursive: true })
const env = {
  ...process.env,
  SILT_EXTENSION: extension,
  SILT_CHROMIUM: process.env.SILT_CHROMIUM || chromium.executablePath(),
  ...(output && { SILT_AUDIT_OUTPUT: output }),
}
const results = []
function run(name, script, runEnv = env) {
  console.log("\n" + name)
  const child = spawnSync(process.execPath, [join(root, "playwright", script), extension], {
    env: runEnv,
    stdio: "inherit",
  })
  if (child.error) console.error(child.error.message)
  results.push({ name, status: child.status === 0 ? "passed" : "failed" })
}
run("Popup and dashboard click audit", "silt-click-audit.mjs")
run("Edge cases and responsive wallet layout", "silt-edge-ux.mjs")
run("Mainnet, privacy and transaction history", "silt-only-ux.mjs")
run("Mixed accounts and portfolio balances", "silt-mixed-accounts.mjs")
// The historical-key migration needs an older extension that supported classical keys.
// The ordinary previous release is used only for the mixed-account upgrade above.
const vaultEnv = { ...env }
delete vaultEnv.SILT_PREVIOUS_EXTENSION
if (process.env.SILT_CLASSICAL_EXTENSION) vaultEnv.SILT_PREVIOUS_EXTENSION = process.env.SILT_CLASSICAL_EXTENSION
if (output && !vaultEnv.SILT_WALLET_RECEIPT) vaultEnv.SILT_WALLET_RECEIPT = join(output, "vault-and-transactions.json")
run("Vault, backups and transfers", "silt-wallet.mjs", vaultEnv)

for (const [name, enabled] of [
  ["Public transfer receipt comparison", env.SILT_PUBLIC_TRANSFER_ID],
  ["Upgrade from the previous release", env.SILT_PREVIOUS_EXTENSION],
  ["Historical classical-key migration", env.SILT_CLASSICAL_EXTENSION],
  ["Signed Docker localnet transactions", env.SILT_WALLET_BIN],
]) {
  if (!enabled) results.push({ name, status: "skipped" })
}
console.table(results)
if (output) writeFileSync(join(output, "ux-suite.json"), JSON.stringify(results, null, 2) + "\n")
if (results.some(result => result.status === "failed")) process.exitCode = 1
