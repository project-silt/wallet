// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch A: the two account switches and two key-change calls (dispute_coldkey_swap
// was taken out, W7 DISPUTE-1: dispute450.test.ts). For each:
// a site may ask for it; its shape is the one reviewed at spec 508; the wallet composes exactly
// siltcli 2.0's bytes (fixtures/tier1-vectors-508.json, made by tier1-vectors.py); the signed
// transaction decodes back to the very call reviewed; and the review says it in plain words.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { type DecodedCall, describeCall } from "./describe"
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
const REGISTRY: string = rt.registryJson()
type Vector = { call: string; params: Record<string, unknown>; bytes: string }
const vectors = JSON.parse(readFileSync(join(here, "fixtures/tier1-vectors-508.json"), "utf8"))
const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}`

const BATCH_A = [
  "SubtensorModule.set_reject_staking_hotkey_growth",
  "SubtensorModule.set_reject_locked_alpha",
  "SubtensorModule.clear_coldkey_swap_announcement",
  "SubtensorModule.release_own_coldkey_swap_destination_reservation",
]
const cases: Vector[] = vectors.cases.filter((c: Vector) => BATCH_A.includes(c.call))
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}
const decode = (bytes: Uint8Array) => rt.decodeCall(bytes) as DecodedCall

test("the vectors are siltcli's, at the reviewed spec, and cover every call of batch A", () => {
  expect(vectors.specVersion).toBe(508)
  expect(vectors.genesis).toBe(info.genesis)
  expect(new Set(cases.map((c) => c.call))).toEqual(new Set(BATCH_A))
})

test("fail-first: a site may ask for each, and capabilities() lists it", () => {
  for (const name of BATCH_A) {
    const c = cases.find((x) => x.call === name) as Vector
    expect(isDappCall(site(name, c.params)), name).toBe(true)
    expect(dappCallNames(), name).toContain(name)
  }
})

test("fail-first: each shape is reviewed at spec 508", () => {
  const shapes = callShapes(REGISTRY, BATCH_A)
  for (const name of BATCH_A) expect(REVIEWED_SHAPES[name], name).toEqual([shapes[name]])
})

test.each(
  cases.map((c) => [c.call, JSON.stringify(c.params), c] as const)
)("the wallet composes siltcli's very bytes: %s %s", (name, _p, c) => {
  const args = composeSiteCall(rt, site(name, c.params), core as unknown as RecipientCore, false)
  const [pallet, method] = name.split(".")
  expect(hex(rt.composeCall(pallet, method, args))).toBe(c.bytes)
})

test.each(
  cases.map((c) => [c.call, JSON.stringify(c.params), c] as const)
)("the signed transaction decodes to the call reviewed: %s %s", (_name, _p, c) => {
  const call = new Uint8Array(Buffer.from(c.bytes.slice(2), "hex"))
  const kp = core.Keypair.fromSeed(new Uint8Array(32).fill(7), core.CryptoType.MlDsa65Fixed)
  const era = { period: 64, current: 1000 }
  const genesis = new Uint8Array(Buffer.from(info.genesis.slice(2), "hex"))
  // signed as the wallet signs (core/silt/keys.ts v2Sign), over this transaction's payload
  const payload = rt.signaturePayload(call, era, 5, 0, null, genesis, genesis)
  const [signed] = rt.encodeSignedExtrinsic(
    call,
    core.ss58Decode(kp.ss58Address),
    kp.signHashed(payload),
    8,
    era,
    5,
    0,
    null,
    true
  ) as [Uint8Array, Uint8Array]
  const tx = rt.decodeExtrinsic(signed) as { call: DecodedCall }
  expect(tx.call).toEqual(decode(call))
  expect(describeCall(tx.call).title).toBe(describeCall(decode(call)).title)
})

const titleOf = (c: Vector) =>
  describeCall(decode(new Uint8Array(Buffer.from(c.bytes.slice(2), "hex"))), { fromSite: true })

test("the reviews, in plain words", () => {
  const seen = cases.map((c) => [c.call.split(".")[1], c.params.enabled, titleOf(c)] as const)
  for (const [, , d] of seen) {
    expect(d.known).toBe(true)
    expect(d.spendSilt).toBe(0n)
    expect(d.notes.join(" ")).toMatch(/Nothing moves/)
  }
  const title = (fn: string, enabled?: boolean) =>
    seen.find(([f, e]) => f === fn && e === enabled)?.[2].title
  expect(title("set_reject_staking_hotkey_growth", true)).toBe(
    "Refuse stake others send you behind new validators"
  )
  expect(title("set_reject_staking_hotkey_growth", false)).toBe(
    "Accept stake others send you behind new validators"
  )
  expect(title("set_reject_locked_alpha", true)).toBe("Refuse locked subnet tokens sent to you")
  expect(title("set_reject_locked_alpha", false)).toBe("Accept locked subnet tokens sent to you")
  expect(title("clear_coldkey_swap_announcement")).toBe("Cancel your pending key change")
  expect(title("release_own_coldkey_swap_destination_reservation")).toBe(
    "Release this account from another account's key change"
  )
})

test("a switch that isn't on or off is refused", () => {
  for (const enabled of ["true", "yes", null, {}, [true]])
    expect(() => {
      const args = composeSiteCall(
        rt,
        site("SubtensorModule.set_reject_locked_alpha", { enabled }),
        core as unknown as RecipientCore,
        false
      )
      const d = describeCall(
        decode(rt.composeCall("SubtensorModule", "set_reject_locked_alpha", args))
      )
      if (!d.known) throw new Error("not known")
    }, String(enabled)).toThrow()
})

test("an extra argument is refused", () => {
  expect(() =>
    composeSiteCall(
      rt,
      site("SubtensorModule.dispute_coldkey_swap", { new_coldkey: "5x" }),
      core as unknown as RecipientCore,
      false
    )
  ).toThrow()
})
