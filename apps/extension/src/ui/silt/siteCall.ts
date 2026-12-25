// SPDX-License-Identifier: GPL-3.0-or-later
// A site's call, composed by the wallet window with the node's own runtime. Recipients must be
// Silt addresses; unknown or extra arguments are refused. A developer call (4.5.0) is checked
// against the developer policy here too, with this runtime's types, and a batch's calls (page
// form `{pallet, method, args}`) become the runtime's call values, one level deep.
import { advancedRefusal } from "@common/siltAdvanced"
import { type DappCall, toCodecArgs } from "@common/siltDapp"
import type { DecodedCall } from "./chain/describe"
import { assertSiltAddresses, type RecipientCore } from "./chain/recipients"

export type SiteRuntime = {
  composeCall: (p: string, f: string, a: unknown) => Uint8Array
  decodeCall: (b: Uint8Array) => unknown
  registryJson: () => string
}

/**
 * Byte fields a site sends as text (4.5.0 tier 1, batch D): the wallet writes them as UTF-8 itself,
 * so "12345" stays text (never a number) and "0x41" stays text (never hex). Each must be a string.
 */
export const TEXT_ARGS: Record<string, readonly string[]> = {
  "SubtensorModule.set_identity": [
    "name",
    "url",
    "github_repo",
    "image",
    "discord",
    "description",
    "additional",
  ],
  "SubtensorModule.set_subnet_identity": [
    "subnet_name",
    "github_repo",
    "subnet_contact",
    "subnet_url",
    "discord",
    "description",
    "logo_url",
    "additional",
  ],
}

const utf8Hex = (s: string) =>
  `0x${Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, "0")).join("")}`

/**
 * A site's commitment (4.5.0 tier 1, batch F1): `{fields: []}` clears it, or one piece
 * `{fields: [{RawN: "0x…"}]}` (N its length, 1 to 128) or `{fields: [{BigRaw: "0x…"}]}`, always
 * as 0x-hex, so text and bytes are never mistaken for each other.
 */
function assertPlainCommitment(info: unknown) {
  const fields = (info as { fields?: unknown } | null)?.fields
  if (!Array.isArray(fields) || fields.length > 1)
    throw new Error("info must be {fields: []} or one piece of data")
  for (const f of fields) {
    const entries = f && typeof f === "object" ? Object.entries(f) : []
    const [name, value] = entries[0] ?? []
    if (entries.length !== 1 || typeof value !== "string" || !/^0x([0-9a-fA-F]{2})+$/.test(value))
      throw new Error("The commitment's data must be 0x-hex")
    const n = (value.length - 2) / 2
    if (name !== (n <= 128 ? `Raw${n}` : "BigRaw"))
      throw new Error(
        `The commitment's data is ${n} bytes, so it is ${n <= 128 ? `Raw${n}` : "BigRaw"}`
      )
  }
}

const isBatch = (c: DappCall) =>
  c.pallet === "Utility" && (c.method === "batch" || c.method === "batch_all")

function assertKnownArgs(page: DappCall, decoded: DecodedCall) {
  const known = new Set(decoded.call_args.map((a) => a.name))
  const extra = Object.keys(page.args).filter((k) => !known.has(k))
  if (extra.length) throw new Error(`Unknown argument ${extra.join(", ")}`)
  // an on/off value is sent as true or false, never 1 or 0, which the codec would also take (W7)
  for (const a of decoded.call_args)
    if (a.type === "bool" && typeof page.args[a.name] !== "boolean")
      throw new Error(`${a.name} must be true or false`)
}

type TypeField = { name?: string; type: number }
type TypeDef = {
  primitive?: string
  composite?: { fields: TypeField[] }
  variant?: { variants: { name: string; fields?: TypeField[] }[] }
  sequence?: { type: number }
  array?: { type: number }
  tuple?: number[]
}
type Registry = { types: { id: number; type: { path?: string[]; def: TypeDef } }[] }

/**
 * The same rule at every depth (W7, 4.5.0): an on/off value inside a struct, an Option, a list or
 * a tuple must also be exactly true or false as the site sent it, as in Staking.validate's
 * prefs.blocked. Walks the site's arguments along the chain's own types.
 */
export function assertStrictBools(registryJson: string, page: DappCall) {
  const reg = JSON.parse(registryJson) as Registry
  const types = new Map(reg.types.map((t) => [t.id, t.type]))
  const rc = reg.types.find((t) => t.type.path?.at(-1) === "RuntimeCall")
  const pallet = rc?.type.def.variant?.variants.find((v) => v.name === page.pallet)
  const calls = pallet?.fields?.length === 1 ? types.get(pallet.fields[0].type) : undefined
  const fn = calls?.def.variant?.variants.find((v) => v.name === page.method)
  const walk = (id: number, value: unknown, path: string, depth: number): void => {
    if (value === undefined || depth > 32) return
    const d = types.get(id)?.def
    if (!d) return
    if (d.primitive === "bool") {
      if (typeof value !== "boolean") throw new Error(`${path} must be true or false`)
      return
    }
    if (value === null) return
    const v = value as Record<string, unknown>
    if (d.composite) {
      const fields = d.composite.fields
      if (fields.length === 1 && !fields[0].name) walk(fields[0].type, value, path, depth + 1)
      else if (fields.every((f) => f.name) && typeof value === "object" && !Array.isArray(value))
        for (const f of fields) walk(f.type, v[f.name as string], `${path}.${f.name}`, depth + 1)
      else if (Array.isArray(value))
        for (const [i, f] of fields.entries()) walk(f.type, value[i], `${path}[${i}]`, depth + 1)
    } else if (d.variant) {
      // an Option's value is sent bare; another enum as { Variant: value } or a bare name
      const some = d.variant.variants.find((x) => x.name === "Some")
      if (some?.fields?.length === 1) walk(some.fields[0].type, value, path, depth + 1)
      else if (typeof value === "object" && !Array.isArray(value))
        for (const [name, inner] of Object.entries(v)) {
          const fields = d.variant.variants.find((y) => y.name === name)?.fields ?? []
          if (fields.length === 1) walk(fields[0].type, inner, `${path}.${name}`, depth + 1)
          else if (Array.isArray(inner))
            for (const [i, f] of fields.entries())
              walk(f.type, inner[i], `${path}.${name}[${i}]`, depth + 1)
        }
    } else if ((d.sequence || d.array) && Array.isArray(value)) {
      const of = (d.sequence ?? d.array)!.type
      for (const [i, x] of value.entries()) walk(of, x, `${path}[${i}]`, depth + 1)
    } else if (d.tuple && Array.isArray(value))
      for (const [i, t] of d.tuple.entries()) walk(t, value[i], `${path}[${i}]`, depth + 1)
  }
  for (const f of fn?.fields ?? []) if (f.name) walk(f.type, page.args[f.name], f.name, 0)
}

/** The codec arguments the wallet signs for `call`. Throws with the reason it can't. */
export function composeSiteCall(
  rt: SiteRuntime,
  call: DappCall,
  core: RecipientCore,
  advanced: boolean
): Record<string, unknown> {
  // Recipients first: another network's address is refused, never re-encoded as 5….
  assertSiltAddresses(core, call.args)
  // every on/off value, at any depth, exactly true or false, before the codec reads it (W7)
  assertStrictBools(rt.registryJson(), call)
  if (advanced) {
    const why = advancedRefusal(rt.registryJson(), call)
    if (why) throw new Error(why)
  }
  if (call.pallet === "Commitments" && call.method === "set_commitment_to")
    assertPlainCommitment(call.args.info)
  const args = toCodecArgs(call.args) as Record<string, unknown>
  for (const name of TEXT_ARGS[`${call.pallet}.${call.method}`] ?? []) {
    const text = call.args[name]
    if (typeof text !== "string") throw new Error(`${name} must be text`)
    args[name] = utf8Hex(text)
  }
  const inner = advanced && isBatch(call) ? (call.args.calls as DappCall[]) : []
  if (inner.length)
    args.calls = inner.map((c) => ({ [c.pallet]: { [c.method]: toCodecArgs(c.args) } }))
  const decoded = rt.decodeCall(rt.composeCall(call.pallet, call.method, args)) as DecodedCall
  assertKnownArgs(call, decoded)
  if (inner.length) {
    const calls = decoded.call_args.find((a) => a.name === "calls")?.value as DecodedCall[]
    if (!Array.isArray(calls) || calls.length !== inner.length)
      throw new Error("The batch didn't read back as sent")
    inner.forEach((c, i) => {
      if (calls[i].call_module !== c.pallet || calls[i].call_function !== c.method)
        throw new Error("The batch didn't read back as sent")
      assertKnownArgs(c, calls[i])
    })
  }
  return args
}
