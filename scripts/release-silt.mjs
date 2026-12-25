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

// Nothing of this computer may end up in the package (audit WA-7): a development build, or an
// ignored .env file that git doesn't show.
if (process.env.PASSWORD !== undefined) throw new Error("Unset PASSWORD before a release")
if (process.env.NODE_ENV && process.env.NODE_ENV !== "production")
  throw new Error(`NODE_ENV is ${process.env.NODE_ENV}: unset it before a release`)
for (const dir of [root, extension])
  for (const f of readdirSync(dir))
    if (f.startsWith(".env") && f !== ".env.sample")
      throw new Error(`Move ${join(dir, f)} away before a release`)

const status = git("status", "--porcelain")
if (status && !dirty) throw new Error("Commit or stash changes first (or pass --dirty for a trial)")
const commit = git("rev-parse", "HEAD")
const out = join(root, "release", version)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

// No WXT_SILT_LOCAL_SITES: a store build leaves it unset, exactly as AMO's reviewer builds
// from the sources, so the Firefox package rebuilds byte-for-byte (and refuses local sites).
const { WXT_SILT_LOCAL_SITES: _localSites, ...inherited } = process.env
inherited.NODE_ENV = "production"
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

// Exactly the files of the commit: one that git ignores can never be published (audit RC-3).
const sources = join(out, `silt-wallet-${version}-sources.zip`)
rmSync(sources, { force: true })
git("archive", "--format=zip", "-9", `--output=${sources}`, commit)
const names = (text) => text.split("\n").filter((f) => f && !f.endsWith("/"))
const packed = names(
  execFileSync("unzip", ["-Z1", sources], { encoding: "utf8", maxBuffer: 1 << 26 })
)
const tracked = names(git("ls-tree", "-r", "--name-only", "-z", commit).replaceAll("\0", "\n"))
if (packed.sort().join("\n") !== tracked.sort().join("\n"))
  throw new Error("The sources zip isn't the commit's files")

// Store builds: siltapp sites only, never local pages (audit W-M2).
const releaseKey = /"([A-Za-z0-9+/=]{2604})"/.exec(
  readFileSync(join(extension, "src/ui/silt/chain/releaseKey.ts"), "utf8")
)[1]
// The published fingerprint, pinned here as well: a swapped releaseKey.ts stops the release (SG-10).
const RELEASE_FINGERPRINT = "f0dc3f1501c613848a95a58f9f47e10e823f700362b638d9bd172ce37bac690f"
const SPKI_PREFIX = Buffer.from("308207b2300b0609608648016503040312038207a100", "hex")
if (
  createHash("sha256")
    .update(SPKI_PREFIX)
    .update(Buffer.from(releaseKey, "base64"))
    .digest("hex") !== RELEASE_FINGERPRINT
)
  throw new Error("releaseKey.ts is not the Silt release key")
const ALLOWED_MATCHES = ["https://siltapp.io/*", "https://testnet.siltapp.io/*"]
for (const dir of ["chrome-mv3", "firefox-mv3"]) {
  const m = JSON.parse(readFileSync(join(out, dir, "manifest.json"), "utf8"))
  const scripts = m.content_scripts ?? []
  const permissions = ["storage", "alarms"]
  const ok =
    JSON.stringify(m.permissions) === JSON.stringify(permissions) &&
    !m.optional_permissions &&
    m.name === "Silt Wallet" &&
    m.version === version &&
    scripts.length === 2 &&
    scripts.every(
      (c) => JSON.stringify([...c.matches].sort()) === JSON.stringify(ALLOWED_MATCHES)
    ) &&
    !m.web_accessible_resources &&
    !m.key &&
    [
      "LICENSE",
      "SILT-NOTICE",
      "SILT-APACHE-2.0",
      "SILT-OFL-1.1",
      "THIRD-PARTY-LICENSES.json",
    ].every((f) => existsSync(join(out, dir, f)))
  if (!ok) throw new Error(`Unexpected ${dir} manifest or missing notices`)
  // Only Lee's release key decides which chain is mainnet (audit SG-2).
  const code = readdirSync(join(out, dir), { recursive: true })
    .filter((f) => String(f).endsWith(".js"))
    .map((f) => readFileSync(join(out, dir, String(f)), "utf8"))
    .join("\n")
  if (!code.includes(releaseKey) || code.includes("silt-rehearsal-genesis"))
    throw new Error(`The ${dir} build doesn't have the release key, or accepts rehearsal files`)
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
