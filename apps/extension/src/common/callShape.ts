// SPDX-License-Identifier: GPL-3.0-or-later
// A call's shape (4.5.0, W7 W45-2): its pallet and call index and names, and the full tree of its
// argument types, read from the chain's own type registry and hashed. Type ids, docs and the
// registry's order don't count, so the same call on another spec version has the same shape
// exactly when it would encode and decode the same way. A site's call on mainnet is signed only
// while its shape equals the one W7 reviewed (siltReviewedShapes.ts).
import { blake2b } from "@noble/hashes/blake2.js"

type Field = { name?: string | null; type: number; typeName?: string | null }
type Variant = { name: string; index: number; fields?: Field[] }
type TypeDef = {
  composite?: { fields: Field[] }
  variant?: { variants: Variant[] }
  sequence?: { type: number }
  array?: { len: number; type: number }
  tuple?: number[]
  primitive?: string
  compact?: { type: number }
  bitSequence?: { bitStoreType: number; bitOrderType: number }
}
type PortableType = {
  id: number
  type: { path?: string[]; params?: { name: string; type?: number | null }[]; def: TypeDef }
}

/** Beyond this many type nodes a call is "too big to compare", and so never matches. */
const MAX_NODES = 20_000

function shapeOf(types: Map<number, PortableType["type"]>, root: unknown): unknown {
  let nodes = 0
  const walk = (id: number, stack: number[]): unknown => {
    if (++nodes > MAX_NODES) throw new Error("too big")
    const back = stack.indexOf(id)
    if (back >= 0) return { recursive: stack.length - back }
    const t = types.get(id)
    if (!t) throw new Error(`no type ${id}`)
    const s = [...stack, id]
    const fields = (fs: Field[] = []) =>
      fs.map((f) => ({ name: f.name ?? null, typeName: f.typeName ?? null, type: walk(f.type, s) }))
    const d = t.def
    const def = d.composite
      ? { composite: fields(d.composite.fields) }
      : d.variant
        ? {
            variant: [...d.variant.variants]
              .sort((a, b) => a.index - b.index)
              .map((v) => ({ name: v.name, index: v.index, fields: fields(v.fields) })),
          }
        : d.sequence
          ? { sequence: walk(d.sequence.type, s) }
          : d.array
            ? { array: { len: d.array.len, type: walk(d.array.type, s) } }
            : d.tuple
              ? { tuple: d.tuple.map((x) => walk(x, s)) }
              : d.primitive !== undefined
                ? { primitive: d.primitive }
                : d.compact
                  ? { compact: walk(d.compact.type, s) }
                  : d.bitSequence
                    ? {
                        bitSequence: [
                          walk(d.bitSequence.bitStoreType, s),
                          walk(d.bitSequence.bitOrderType, s),
                        ],
                      }
                    : (() => {
                        throw new Error(`unknown type kind ${Object.keys(d).join(",")}`)
                      })()
    return { path: t.path ?? [], def }
  }
  return (root as (w: typeof walk) => unknown)(walk)
}

const hex = (b: Uint8Array) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`

/**
 * "Pallet.method" → the call's shape hash, for each name asked about. A call the registry doesn't
 * have, or one too big to compare, maps to null.
 */
export function callShapes(registryJson: string, names: string[]): Record<string, string | null> {
  const parsed = JSON.parse(registryJson) as { types: PortableType[] }
  const types = new Map(parsed.types.map((t) => [t.id, t.type]))
  const calls = parsed.types.filter((t) => t.type.path?.at(-1) === "RuntimeCall")
  if (calls.length !== 1) throw new Error("The chain's metadata has no single RuntimeCall")
  const pallets = calls[0].type.def.variant?.variants ?? []
  const out: Record<string, string | null> = {}
  for (const name of names) {
    out[name] = null
    const [palletName, method] = name.split(".")
    const pallet = pallets.find((p) => p.name === palletName)
    const inner = pallet?.fields?.length === 1 ? types.get(pallet.fields[0].type) : undefined
    const call = inner?.def.variant?.variants.find((v) => v.name === method)
    if (!pallet || !call) continue
    try {
      const shape = shapeOf(types, (walk: (id: number, s: number[]) => unknown) => ({
        pallet: { name: pallet.name, index: pallet.index },
        call: { name: call.name, index: call.index },
        fields: (call.fields ?? []).map((f) => ({
          name: f.name ?? null,
          typeName: f.typeName ?? null,
          type: walk(f.type, []),
        })),
      }))
      out[name] = hex(blake2b(new TextEncoder().encode(JSON.stringify(shape)), { dkLen: 32 }))
    } catch {
      out[name] = null
    }
  }
  return out
}
