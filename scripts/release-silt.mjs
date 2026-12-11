// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet release packages (plan task D9): Chrome and Firefox zips, the sources zip for
// Firefox's review, SHA256SUMS and release.json, in release/<version>/. Nothing is published or
// signed here: Lee signs SHA256SUMS with the release key and attaches everything to a GitHub
// release (draft) himself.
//
//   node scripts/release-silt.mjs            # needs a clean git tree
//   node scripts/release-silt.mjs --dirty    # for a trial run
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const extension = join(root, "apps/extension")
const { version } = JSON.parse(readFileSync(join(extension, "package.json"), "utf8"))
const dirty = process.argv.includes("--dirty")
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim()

const status = git("status", "--porcelain")
if (status && !dirty) throw new Error("Commit or stash changes first (or pass --dirty for a trial)")
const commit = git("rev-parse", "HEAD")
const out = join(root, "release", version)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

// No WXT_SILT_LOCAL_SITES: a store build leaves it unset, exactly as AMO's reviewer builds
// from the sources, so the Firefox package rebuilds byte-for-byte (and refuses local sites).
const { WXT_SILT_LOCAL_SITES: _localSites, ...inherited } = process.env
const env = {
  ...inherited,
  NOBROWSER: "1",
  BUILD_TYPE: "silt-release",
  SILT_BUILD_DIR: out,
  SENTRY_AUTH_TOKEN: "",
  SENTRY_DSN: "",
  POSTHOG_AUTH_TOKEN: "",
}
const wxt = (...a) =>
  execFileSync(join(extension, "node_modules/.bin/wxt"), a, {
    cwd: extension,
    env,
    stdio: "inherit",
  })

// The Chrome build's manifest and notices are checked by build-silt.mjs first.
execFileSync("node", [join(root, "scripts/build-silt.mjs")], {
  cwd: root,
  stdio: "inherit",
  env: inherited,
})
wxt("zip", "-b", "chrome")
wxt("zip", "-b", "firefox")

// Store builds: siltapp sites only, never local pages (audit W-M2).
const ALLOWED_MATCHES = [
  "https://localnet.siltapp.io/*",
  "https://siltapp.io/*",
  "https://testnet.siltapp.io/*",
]
for (const dir of ["chrome-mv3", "firefox-mv3"]) {
  const m = JSON.parse(readFileSync(join(out, dir, "manifest.json"), "utf8"))
  const scripts = m.content_scripts ?? []
  const ok =
    m.name === "Silt Wallet" &&
    m.version === version &&
    scripts.length === 2 &&
    scripts.every(
      (c) => JSON.stringify([...c.matches].sort()) === JSON.stringify(ALLOWED_MATCHES)
    ) &&
    !m.web_accessible_resources &&
    !m.key &&
    ["LICENSE", "SILT-NOTICE"].every((f) => existsSync(join(out, dir, f)))
  if (!ok) throw new Error(`Unexpected ${dir} manifest or missing notices`)
}

const zips = readdirSync(out)
  .filter((f) => f.endsWith(".zip"))
  .sort()
const expected = ["chrome", "firefox", "sources"].map((k) => `silt-wallet-${version}-${k}.zip`)
for (const z of expected) if (!zips.includes(z)) throw new Error(`Missing ${z}`)
const sha = (f) =>
  createHash("sha256")
    .update(readFileSync(join(out, f)))
    .digest("hex")
const sums = expected.map((f) => `${sha(f)}  ${f}`).join("\n") + "\n"
writeFileSync(join(out, "SHA256SUMS"), sums)
writeFileSync(
  join(out, "release.json"),
  `${JSON.stringify(
    {
      name: "Silt Wallet",
      version,
      commit,
      dirty: !!status,
      built: new Date().toISOString(),
      files: Object.fromEntries(
        expected.map((f) => [f, { sha256: sha(f), bytes: statSync(join(out, f)).size }])
      ),
      upstream:
        "Talisman Wallet v3.7.1 (125ff52b45a3be8d57707cf7980b4ac8f08866f5), GPL-3.0-or-later",
    },
    null,
    2
  )}\n`
)
for (const dir of ["chrome-mv3", "firefox-mv3"])
  rmSync(join(out, dir), { recursive: true, force: true })
process.stdout.write(
  `\n${sums}\nRelease files in ${out}${status ? " (TRIAL: the tree had uncommitted changes)" : ""}\n`
)
