// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1: Silt Console is never in the manifest's content scripts or required sites, only in
// optional_host_permissions, and the manifest, both release guards and the code use one list.
// Adding "scripting" is the only new permission. (DESIGN-console-451.md; W7.)
import { readFileSync } from "node:fs"
import path from "node:path"
import { expect, test } from "vitest"
import { ALLOWED_MATCHES, CONSOLE_MATCHES, CONSOLE_ORIGINS, isAllowedOrigin } from "./siltDapp"

const root = path.resolve(__dirname, "../../../..")
const read = (f: string) => readFileSync(path.join(root, f), "utf8")
const wxt = read("apps/extension/wxt.config.ts")
const build = read("scripts/build-silt.mjs")
const release = read("scripts/release-silt.mjs")
const list = (text: string, name: string) => {
  const m = new RegExp(`${name}:? ?=? ?\\[([^\\]]*)\\]`).exec(text)
  if (!m) throw new Error(`${name} not found`)
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])
}

test("Console's two sites are one list, used by the manifest and both guards", () => {
  expect(CONSOLE_ORIGINS).toEqual([
    "https://console.siltapp.io",
    "https://console.testnet.siltapp.io",
  ])
  expect(list(wxt, "optional_host_permissions")).toEqual(CONSOLE_MATCHES)
  expect(list(build, "const CONSOLE_MATCHES")).toEqual(CONSOLE_MATCHES)
  expect(list(release, "const CONSOLE_MATCHES")).toEqual(CONSOLE_MATCHES)
})

test("Console is never a required site: not in the content scripts, not allowed without a grant", () => {
  for (const m of CONSOLE_MATCHES) expect(ALLOWED_MATCHES).not.toContain(m)
  for (const o of CONSOLE_ORIGINS) expect(isAllowedOrigin(o)).toBe(false)
  expect(list(wxt, "host_permissions")).toEqual(["http://127.0.0.1/*", "http://localhost/*"])
  expect(list(release, "const ALLOWED_MATCHES")).toEqual([
    "https://siltapp.io/*",
    "https://testnet.siltapp.io/*",
  ])
})

test("the permissions are 4.5.0's plus scripting, in the manifest and both guards", () => {
  const want = ["storage", "alarms", "activeTab", "scripting"]
  expect(list(wxt, "permissions")).toEqual(want)
  expect(list(build, "const PERMISSIONS")).toEqual(want)
  expect(list(release, "const permissions")).toEqual(want)
})

test("the guards fail a build whose optional sites differ, or that gains externally_connectable", () => {
  expect(build).toContain("!same(manifest.optional_host_permissions, CONSOLE_MATCHES)")
  expect(build).toContain("manifest.externally_connectable ||")
  expect(build).toContain("manifest.optional_permissions ||")
  expect(release).toMatch(
    /optional_host_permissions \?\? \[\]\)\]\.sort\(\)\) ===\s+JSON\.stringify\(CONSOLE_MATCHES\)/
  )
  expect(release).toContain("!m.externally_connectable")
})
