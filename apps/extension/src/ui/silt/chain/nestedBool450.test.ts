// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, W7's note on tier 1: the wallet checks that an on/off argument is sent as true or false
// (never 1 or 0, which the codec would also take), but only for top-level arguments (siteCall.ts).
// W7: extend it to nested on/off values when a reviewed call has one. This walks every call a site
// may send, in Silt mainnet's spec 508 types. One has: Staking.validate's prefs.blocked. So the
// rule now holds at every depth (assertStrictBools), and this lists the nested ones, so a new one
// is seen and gets a test.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { dappCallNames } from "@common/siltDapp"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { nodeCore } from "./fixtures/runtime"
import type { RecipientCore } from "./recipients"

const here = dirname(fileURLToPath(import.meta.url))
const info = JSON.parse(readFileSync(join(here, "fixtures/mainnet-508-metadata.json"), "utf8"))
const raw = gunzipSync(readFileSync(join(here, "fixtures/mainnet-508-metadata.scale.gz")))
const core = nodeCore()
const rt = new core.Runtime(
  new Uint8Array(raw.subarray(1 + [1, 2, 4][raw[1] & 3])),
  info.specVersion,
  info.transactionVersion,
  42
)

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
type PortableType = { path?: string[]; def: Def }
const registry = JSON.parse(rt.registryJson()) as { types: { id: number; type: PortableType }[] }
const types = new Map(registry.types.map((t) => [t.id, t.type]))

/** Whether type `id` holds a bool anywhere inside it (itself included). */
function holdsBool(id: number, seen = new Set<number>()): boolean {
  if (seen.has(id)) return false
  seen.add(id)
  const d = types.get(id)?.def
  if (!d) return false
  if (d.primitive === "bool") return true
  const inner: number[] = [
    ...(d.composite?.fields.map((f) => f.type) ?? []),
    ...(d.variant?.variants.flatMap((v) => (v.fields ?? []).map((f) => f.type)) ?? []),
    ...(d.sequence ? [d.sequence.type] : []),
    ...(d.array ? [d.array.type] : []),
    ...(d.tuple ?? []),
    ...(d.compact ? [d.compact.type] : []),
  ]
  return inner.some((t) => holdsBool(t, seen))
}

const runtimeCall = registry.types.find((t) => t.type.path?.at(-1) === "RuntimeCall")!
function fieldsOf(name: string): Field[] {
  const [pallet, method] = name.split(".")
  const p = runtimeCall.type.def.variant?.variants.find((v) => v.name === pallet)
  const calls = p?.fields?.length === 1 ? types.get(p.fields[0].type) : undefined
  const fn = calls?.def.variant?.variants.find((v) => v.name === method)
  if (!fn) throw new Error(`spec 508 has no ${name}`)
  return fn.fields ?? []
}

test("every call a site may send exists at spec 508", () => {
  expect(dappCallNames().length).toBeGreaterThan(30)
  for (const name of dappCallNames()) expect(() => fieldsOf(name)).not.toThrow()
})

test("the calls a site may send with an on/off value below the top level: only validate.prefs", () => {
  const nested: string[] = []
  for (const name of dappCallNames())
    for (const f of fieldsOf(name)) {
      if (types.get(f.type)?.def.primitive === "bool") continue // checked by siteCall.ts
      if (holdsBool(f.type)) nested.push(`${name}.${f.name}`)
    }
  expect(nested).toEqual(["Staking.validate.prefs"])
})

const validate = (blocked: unknown) => ({
  pallet: "Staking",
  method: "validate",
  args: { prefs: { commission: 50_000_000, blocked } },
})
const compose = (call: ReturnType<typeof validate>) =>
  composeSiteCall(rt, call, core as unknown as RecipientCore, false)

test.each([1, 0, "true", "false", null])("validate with prefs.blocked = %j is refused", (b) => {
  expect(() => compose(validate(b))).toThrow("prefs.blocked must be true or false")
})

test.each([true, false])("validate with prefs.blocked = %j is composed", (b) => {
  expect(() => compose(validate(b))).not.toThrow()
})

test("the walk finds a nested bool where there is one (Option<bool> or a struct)", () => {
  const optionBool = registry.types.find(
    (t) =>
      t.type.path?.at(-1) === "Option" &&
      t.type.def.variant?.variants.some((v) =>
        v.fields?.some((f) => types.get(f.type)?.def.primitive === "bool")
      )
  )
  expect(optionBool).toBeDefined()
  expect(holdsBool(optionBool!.id)).toBe(true)
})
