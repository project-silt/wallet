// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"

const verifier = fileURLToPath(new URL("./check-silt-sanitizer.mjs", import.meta.url))
const lock = parse(readFileSync(new URL("../pnpm-lock.yaml", import.meta.url), "utf8"))
const expected = lock.importers["apps/extension"].dependencies.dompurify.version

test("a release must contain exactly the locked sanitizer in the notices and JavaScript", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "silt-sanitizer-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  function check(notice, versions) {
    writeFileSync(
      join(dir, "THIRD-PARTY-LICENSES.json"),
      JSON.stringify([{ name: "dompurify", version: notice }])
    )
    writeFileSync(
      join(dir, "chunk.js"),
      versions.map((v) => `p.version="${v}",p.removed=[]`).join(";")
    )
    return spawnSync(process.execPath, [verifier, dir], { encoding: "utf8" })
  }
  const valid = check(expected, [expected])
  assert.equal(valid.status, 0, valid.stderr)
  for (const [notice, versions] of [
    [expected, []],
    ["stale", [expected]],
    [expected, ["stale"]],
    [expected, [expected, "stale"]],
  ]) {
    const mismatch = check(notice, versions)
    assert.equal(mismatch.status, 1)
    assert.match(mismatch.stderr, /DOMPurify version mismatch/)
  }
})
