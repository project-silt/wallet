// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const [productionScan, fullScan, modulesDirectory, extensionDirectory] = process.argv.slice(2)
if (process.argv.length !== 6)
  throw new Error("Usage: node scripts/check-silt-dependencies.mjs PROD.json FULL.json ROLLUP_INVENTORY_DIR EXTENSION_DIR")
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"))
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex")
const modules = new Map()
const entries = new Set()
const licenses = readJson(join(extensionDirectory, "THIRD-PARTY-LICENSES.json"))
const licensed = new Set(licenses.map(({name, version}) => name + "@" + version))
for (const filename of readdirSync(modulesDirectory)) {
  const inventory = readJson(join(modulesDirectory, filename))
  for (const entry of inventory.entrypoints) {
    assert(!entries.has(entry), "Use an empty inventory directory for each build")
    entries.add(entry)
  }
  for (const [pkg, paths] of Object.entries(inventory.packageModules)) {
    assert(licensed.has(pkg), "Missing third-party notice for " + pkg)
    const merged = modules.get(pkg) ?? new Set()
    for (const path of paths) merged.add(path)
    modules.set(pkg, merged)
  }
}
assert(entries.has("background.js"), "Missing service-worker inventory")
for (const page of ["popup", "dashboard", "onboarding", "support"])
  assert([...entries].some((entry) => entry.startsWith("chunks/" + page + "-")), "Missing " + page)
for (const pkg of modules.keys())
  assert(!/^(?:crypto-browserify|elliptic|@ethersproject\/signing-key)@/.test(pkg), "Retired backend emitted: " + pkg)
const bigintModules = modules.get("bigint-buffer@1.1.5")
if (bigintModules) assert.deepEqual([...bigintModules].sort(), ["dist/browser.js"])

const reviewed = new Map([
  ["GHSA-3gc7-fjrx-p6mg", ["bigint-buffer", "1.1.5", "The extension ships the JavaScript browser entry. Its native addon is absent and its install script is disabled."]],
  ["GHSA-848j-6mx2-7j84", ["elliptic", "6.6.1", "The Rollup inventory contains neither elliptic nor the vendored copy from ethers v5."]],
])
function check(file) {
  const report = readJson(file)
  assert(report.advisories && report.metadata?.vulnerabilities, "Registry audit failed")
  const remaining = Object.values(report.advisories).map((item) => {
    const id = item.github_advisory_id
    const rule = reviewed.get(id)
    assert(rule, "Review new dependency advisory: " + id)
    const versions = [...new Set(item.findings.map((finding) => finding.version))].sort()
    assert.equal(item.module_name, rule[0])
    assert.deepEqual(versions, [rule[1]], "An affected package version changed")
    const pkg = item.module_name + "@" + versions[0]
    return {id, package: pkg, severity: item.severity, renderedModules: [...(modules.get(pkg) ?? [])].sort(),
      disposition: modules.has(pkg) || item.module_name !== "bigint-buffer" ? rule[2] : "Absent from this bundle.", advisory: "https://github.com/advisories/" + id}
  }).sort((a, b) => a.id.localeCompare(b.id))
  assert.equal(Object.values(report.metadata.vulnerabilities).reduce((a, b) => a + b, 0), remaining.length)
  return {scannedDependencies: report.metadata.totalDependencies, counts: report.metadata.vulnerabilities, remaining}
}
const build = readJson(join(extensionDirectory, "silt-wxt-inventory.json"))
for (const [file, hash] of Object.entries(build.files)) {
  assert.equal(sha256(join(extensionDirectory, file)), hash, "Packaged file changed: " + file)
  assert(!/\.node$/.test(file), "Native Node addon shipped: " + file)
}
const manifest = readJson(join(extensionDirectory, "manifest.json"))
assert.deepEqual([...manifest.permissions].sort(), ["alarms", "storage"])
for (const key of ["content_scripts", "externally_connectable", "web_accessible_resources"])
  assert.equal(manifest[key], undefined, "Unexpected website integration: " + key)
const wallet = fileURLToPath(new URL("../", import.meta.url))
console.log(JSON.stringify({
  upstream: build.upstream,
  lockfileSha256: sha256(join(wallet, "pnpm-lock.yaml")),
  production: check(productionScan), fullWorkspace: check(fullScan),
  build: {
    renderedPackages: modules.size, entrypoints: [...entries].sort(),
    packageLicenseEntries: licensed.size, permissions: manifest.permissions, hosts: manifest.host_permissions,
    manifestSha256: sha256(join(extensionDirectory, "manifest.json")),
    artifactInventorySha256: sha256(join(extensionDirectory, "silt-wxt-inventory.json")),
    signingWasmSha256: sha256(join(extensionDirectory, "silt-crypto/wallet-crypto.wasm")),
  },
}, null, 2))
