// SPDX-License-Identifier: GPL-3.0-or-later
// A call's byte fields, read from its raw SCALE bytes by type (4.5.0 tier 1, W7 on batch B).
// The decoder shows a byte field as text when it happens to be valid UTF-8 and as 0x-hex
// otherwise, so a review can't tell the text "0x01ab" from the bytes 01 ab. Here every
// top-level byte field (Vec<u8>, and a bounded wrapper around one) comes from the raw bytes
// themselves, always as hex. Every other field is re-encoded from its decoded value and must
// equal its raw bytes exactly, and the fields must use up the whole call; else this throws and
// the review isn't signed.

type Field = { name?: string | null; type: number }
type TypeDef = {
  composite?: { fields: Field[] }
  variant?: { variants: { name: string; index: number; fields?: Field[] }[] }
  sequence?: { type: number }
  primitive?: string
}
type Registry = { types: { id: number; type: { path?: string[]; def: TypeDef } }[] }

export type ExactRuntime = {
  registryJson: () => string
  encode: (typeString: string, value: unknown) => Uint8Array
}

const registries = new WeakMap<object, Map<number, { path?: string[]; def: TypeDef }>>()
const typesOf = (rt: ExactRuntime) => {
  let m = registries.get(rt)
  if (!m) {
    const r = JSON.parse(rt.registryJson()) as Registry
    m = new Map(r.types.map((t) => [t.id, t.type]))
    registries.set(rt, m)
  }
  return m
}

const hex = (b: Uint8Array) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`

/** SCALE compact length at `at`: [value, bytes it took]. */
function compactAt(b: Uint8Array, at: number): [number, number] {
  const mode = b[at] & 3
  if (mode === 0) return [b[at] >> 2, 1]
  if (mode === 1) return [(b[at] | (b[at + 1] << 8)) >> 2, 2]
  if (mode === 2)
    return [((b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) >>> 2) + b[at + 3] * 2 ** 22, 4]
  throw new Error("A byte field is too long to read")
}

/** A sequence of u8, directly or as a one-field wrapper (BoundedVec, WeakBoundedVec). */
function isBytes(types: ReturnType<typeof typesOf>, id: number, depth = 0): boolean {
  const t = types.get(id)
  if (!t || depth > 2) return false
  const d = t.def
  if (d.sequence) return types.get(d.sequence.type)?.def.primitive === "u8"
  if (d.composite?.fields.length === 1) return isBytes(types, d.composite.fields[0].type, depth + 1)
  return false
}

/**
 * A commitment's data (pallet_commitments CommitmentInfo), read from the raw bytes at `at`:
 * none (it clears) or one plain piece, Raw1..Raw128 or BigRaw. Hashes, timelocked data and
 * the rest can't be shown plainly, so they throw (4.5.0 tier 1, batch F1).
 */
function commitmentAt(
  types: ReturnType<typeof typesOf>,
  call: Uint8Array,
  at: number
): [`0x${string}` | undefined, number] {
  const data = [...types.values()].find(
    (t) => t.path?.at(-1) === "Data" && t.path.includes("pallet_commitments")
  )
  const [count, took] = compactAt(call, at)
  let pos = at + took
  if (count === 0) return [undefined, pos]
  if (count !== 1) throw new Error("A commitment of more than one piece can't be shown plainly")
  const name = data?.def.variant?.variants.find((v) => v.index === call[pos])?.name ?? ""
  pos += 1
  let len: number
  const fixed = /^Raw(\d+)$/.exec(name)
  if (fixed && Number(fixed[1]) >= 1) len = Number(fixed[1])
  else if (name === "BigRaw") {
    const [n, t] = compactAt(call, pos)
    len = n
    pos += t
  } else throw new Error("This commitment can't be shown plainly")
  if (pos + len > call.length) throw new Error("The call can't be read")
  return [hex(call.subarray(pos, pos + len)) as `0x${string}`, pos + len]
}

/**
 * Every top-level byte field of `call` as exact hex, by argument name. `values` are the call's
 * decoded argument values in order (decodeCall's `call_args`).
 */
export function exactBytes(
  rt: ExactRuntime,
  call: Uint8Array,
  values: { name: string; value: unknown }[]
): Record<string, `0x${string}`> {
  const types = typesOf(rt)
  const runtimeCall = [...types.values()].find((t) => t.path?.at(-1) === "RuntimeCall")
  const pallet = runtimeCall?.def.variant?.variants.find((v) => v.index === call[0])
  const palletEnum = pallet?.fields?.[0] && types.get(pallet.fields[0].type)
  const fn = palletEnum?.def.variant?.variants.find((v) => v.index === call[1])
  if (!fn) throw new Error("The call can't be read")
  const fields = fn.fields ?? []
  if (fields.length !== values.length) throw new Error("The call can't be read")
  const out: Record<string, `0x${string}`> = {}
  let at = 2
  fields.forEach((f, i) => {
    if (f.name !== values[i].name) throw new Error("The call can't be read")
    if (types.get(f.type)?.path?.at(-1) === "CommitmentInfo") {
      const [data, next] = commitmentAt(types, call, at)
      if (data) out[values[i].name] = data
      at = next
    } else if (isBytes(types, f.type)) {
      const [len, took] = compactAt(call, at)
      const start = at + took
      if (start + len > call.length) throw new Error("The call can't be read")
      out[values[i].name] = hex(call.subarray(start, start + len)) as `0x${string}`
      at = start + len
    } else {
      const enc = rt.encode(`scale_info::${f.type}`, values[i].value)
      const raw = call.subarray(at, at + enc.length)
      if (raw.length !== enc.length || raw.some((x, j) => x !== enc[j]))
        throw new Error("The call can't be read")
      at += enc.length
    }
  })
  if (at !== call.length) throw new Error("The call can't be read")
  return out
}
