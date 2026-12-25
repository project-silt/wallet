// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0: Silt mainnet runs spec 510 (fixtures/mainnet-510-metadata.*, read Dec 22 2026), while
// the reviewed call shapes and tier 1 vectors were taken at 508. On mainnet a site's call is signed
// only if its shape on the live runtime is one W7 reviewed (pinned.ts, W45-2), so a shape that
// changed in 510 would be refused there. This checks every call a site may send against 510, and
// repeats the nested on/off walk (nestedBool450.test.ts) on 510 (W7).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames } from "@common/siltDapp"
import { MAINNET_GENESIS, REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { nodeCore } from "./fixtures/runtime"

const here = dirname(fileURLToPath(import.meta.url))
const load = (spec: number) => {
  const info = JSON.parse(
    readFileSync(join(here, `fixtures/mainnet-${spec}-metadata.json`), "utf8")
  )
  const raw = gunzipSync(readFileSync(join(here, `fixtures/mainnet-${spec}-metadata.scale.gz`)))
  const rt = new (nodeCore().Runtime)(
    new Uint8Array(raw.subarray(1 + [1, 2, 4][raw[1] & 3])),
    info.specVersion,
    info.transactionVersion,
    42
  )
  return { info, registry: rt.registryJson() as string }
}
const m510 = load(510)

test("the fixture is Silt mainnet at spec 510", () => {
  expect(m510.info.specVersion).toBe(510)
  expect(m510.info.genesis).toBe(MAINNET_GENESIS)
})

test("every call a site may send has a reviewed shape at 510", () => {
  const shapes = callShapes(m510.registry, dappCallNames())
  const changed = dappCallNames().filter(
    (n) => !(REVIEWED_SHAPES[n] ?? []).includes(shapes[n] ?? "")
  )
  expect(changed).toEqual([])
})

type Field = { name?: string; type: number }
type Def = {
  primitive?: string
  composite?: { fields: Field[] }
  variant?: { variants: { name: string; fields?: Field[] }[] }
  sequence?: { type: number }
  array?: { type: number }
  tuple?: number[]
  compact?: { type: number }
}
test("at 510 too, the only nested on/off value in a site call is Staking.validate's prefs", () => {
  const reg = JSON.parse(m510.registry) as {
    types: { id: number; type: { path?: string[]; def: Def } }[]
  }
  const types = new Map(reg.types.map((t) => [t.id, t.type]))
  const holdsBool = (id: number, seen = new Set<number>()): boolean => {
    if (seen.has(id)) return false
    seen.add(id)
    const d = types.get(id)?.def
    if (!d) return false
    if (d.primitive === "bool") return true
    return [
      ...(d.composite?.fields.map((f) => f.type) ?? []),
      ...(d.variant?.variants.flatMap((v) => (v.fields ?? []).map((f) => f.type)) ?? []),
      ...(d.sequence ? [d.sequence.type] : []),
      ...(d.array ? [d.array.type] : []),
      ...(d.tuple ?? []),
      ...(d.compact ? [d.compact.type] : []),
    ].some((t) => holdsBool(t, seen))
  }
  const rc = reg.types.find((t) => t.type.path?.at(-1) === "RuntimeCall")!
  const nested: string[] = []
  for (const name of dappCallNames()) {
    const [pallet, method] = name.split(".")
    const p = rc.type.def.variant?.variants.find((v) => v.name === pallet)
    const calls = p?.fields?.length === 1 ? types.get(p.fields[0].type) : undefined
    const fn = calls?.def.variant?.variants.find((v) => v.name === method)
    for (const f of fn?.fields ?? []) {
      if (types.get(f.type)?.def.primitive === "bool") continue
      if (holdsBool(f.type)) nested.push(`${name}.${f.name}`)
    }
  }
  expect(nested).toEqual(["Staking.validate.prefs"])
})
