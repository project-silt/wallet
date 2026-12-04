// SPDX-License-Identifier: GPL-3.0-or-later
// Check the actual unpacked Chrome release, including bundles built on another machine.
import { readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parse } from "yaml"

if (process.argv.length !== 3)
  throw new Error("Usage: node scripts/check-silt-sanitizer.mjs EXTENSION_DIR")
const directory = resolve(process.argv[2])
const lock = parse(readFileSync(new URL("../pnpm-lock.yaml", import.meta.url), "utf8"))
const expected = lock.importers["apps/extension"].dependencies.dompurify.version
const notices = JSON.parse(readFileSync(join(directory, "THIRD-PARTY-LICENSES.json"), "utf8"))
const declared = notices.filter((entry) => entry.name === "dompurify").map((entry) => entry.version)
const bundled = new Set()

// DOMPurify initializes its public version and removed list together. If an
// upgrade changes that signature, inspect the new output before allowing it.
const initialization =
  /([\w$]+)\.version\s*=\s*["']([^"']+)["']\s*[,;]\s*\1\.removed\s*=\s*\[\s*\]/g
for (const entry of readdirSync(directory, { withFileTypes: true, recursive: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".js")) continue
  const source = readFileSync(join(entry.parentPath, entry.name), "utf8")
  for (const match of source.matchAll(initialization)) bundled.add(match[2])
}
if (
  typeof expected !== "string" ||
  declared.length !== 1 ||
  declared[0] !== expected ||
  bundled.size !== 1 ||
  !bundled.has(expected)
) {
  throw new Error(
    `DOMPurify version mismatch. Lock: ${expected}. Notices: ${declared.join(", ") || "missing"}. JS: ${[...bundled].join(", ") || "missing"}.`
  )
}
console.log(`DOMPurify ${expected} matches the lock, notices and compiled JavaScript.`)
