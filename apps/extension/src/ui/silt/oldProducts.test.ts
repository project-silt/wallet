// SPDX-License-Identifier: GPL-3.0-or-later
// No screen or message names an old product (Lee, Dec 13): nobody uses anything but what Silt
// launches. "Have SILT from mining?" is the one way in for the mining accounts of the
// first Silt chain. Mining was open to everyone from its first block, so no text calls it "before
// launch": that sounds like a pre-mine (Lee, Dec 14).
import { readdirSync, readFileSync } from "node:fs"
import { expect, test } from "vitest"

const OLD =
  /Silt Wallet \d|Wallet 4\b|\b3\.x\b|\b(new|old|v1|v2) siltcli|Silt v[12]\b|\bv[12] (account|phrase|wallet)|[Ee]arlier (Silt )?account|[Oo]lder (Silt|wallet|account)|December 2026|block 400,00|(before|at|since) (the )?launch|[Pp]re-?(launch|mine)/

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]
  )

test("no text in the wallet names an old product or calls mining a pre-mine", () => {
  const found = ["src/ui", "src/core", "src/common", "entrypoints"]
    .flatMap(files)
    .filter((f) => /\.(ts|tsx|html|json)$/.test(f) && !/\.test\.|fixtures|\/vendor\//.test(f))
    .flatMap((f) =>
      readFileSync(f, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .map((line) => line.replace(/(^|\s)\/\/.*$/, ""))
        .filter((line) => OLD.test(line))
        .map((line) => `${f}: ${line.trim()}`)
    )
  expect(found).toEqual([])
})
