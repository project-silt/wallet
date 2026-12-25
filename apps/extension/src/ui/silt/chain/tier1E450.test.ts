// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch E: plain SILT transfers, Balances.transfer_keep_alive and
// transfer_allow_death, as the accepted spec has them: the amount, the unseen-address stop on the
// site's dest, and with allow_death "this account can be closed". transfer_all stays refused
// (tier 2). For each: a site may ask for it; its shape is the one reviewed at spec 508; the wallet
// composes exactly siltcli 2.0's bytes; the signed transaction decodes back to the very call.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import type { SiltClient } from "./client"
import { CLOSING_NOTE, type DecodedCall, describeCall } from "./describe"
import { exactBytes } from "./exactBytes"
import { nodeCore } from "./fixtures/runtime"
import { assertRecipientsCleared, destinationsOf, type RecipientCore } from "./recipients"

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
type Vector = {
  call: string
  siltcli: { op: string; fields: Record<string, unknown> }
  params: Record<string, unknown>
  bytes: string
}
const vectors = JSON.parse(readFileSync(join(here, "fixtures/tier1-vectors-508.json"), "utf8"))
const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}`
const unhex = (h: string) => new Uint8Array(Buffer.from(h.slice(2), "hex"))

const OTHER = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"
const BATCH_E = ["Balances.transfer_keep_alive", "Balances.transfer_allow_death"]
const cases: Vector[] = vectors.cases.filter((c: Vector) => BATCH_E.includes(c.call))
const byCall = (name: string) => cases.filter((c) => c.call === name)[0]
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}
const read = (bytes: Uint8Array) => {
  const d = rt.decodeCall(bytes) as DecodedCall
  d.exact_bytes = exactBytes(rt, bytes, d.call_args)
  return d
}
const reviewOf = (bytes: Uint8Array) => describeCall(read(bytes), { fromSite: true })
/** a chain where no address has an account or any record: every dest is unseen */
const emptyChain = {
  storageOrDefault: async () => true,
  storage: async () => ({ nonce: 0, data: { free: 0n, reserved: 0n, frozen: 0n } }),
  runtime: async () => ({ storageKey: () => new Uint8Array([1]) }),
  nonce: async () => 0,
  call: async () => null,
} as unknown as SiltClient

test("the vectors are siltcli's, at the reviewed spec, and cover batch E", () => {
  expect(vectors.specVersion).toBe(508)
  expect(new Set(cases.map((c) => c.call))).toEqual(new Set(BATCH_E))
  expect(cases).toHaveLength(2)
})

test("fail-first: a site may ask for each, and capabilities() lists it", () => {
  for (const c of cases) expect(isDappCall(site(c.call, c.params)), c.call).toBe(true)
  for (const name of BATCH_E) expect(dappCallNames()).toContain(name)
})

test("fail-first: each shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), BATCH_E)
  for (const name of BATCH_E) expect(REVIEWED_SHAPES[name], name).toEqual([shapes[name]])
})

test("W7: transfer_all and the rest of Balances stay refused", () => {
  for (const method of ["transfer_all", "force_transfer", "transfer", "burn", "force_set_balance"])
    expect(isDappCall(site(`Balances.${method}`, {})), method).toBe(false)
  expect(dappCallNames()).not.toContain("Balances.transfer_all")
})

test.each(
  cases.map((c) => [c.call, c] as const)
)("the wallet composes siltcli's very bytes: %s", (_name, c) => {
  const args = composeSiteCall(rt, site(c.call, c.params), core as unknown as RecipientCore, false)
  const [pallet, method] = c.call.split(".")
  expect(hex(rt.composeCall(pallet, method, args))).toBe(c.bytes)
})

test.each(
  cases.map((c) => [c.call, c] as const)
)("the signed transaction decodes to the call reviewed: %s", (_name, c) => {
  const call = unhex(c.bytes)
  const kp = core.Keypair.fromSeed(new Uint8Array(32).fill(7), core.CryptoType.MlDsa65Fixed)
  const era = { period: 64, current: 1000 }
  const genesis = unhex(info.genesis)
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
  expect(tx.call).toEqual(rt.decodeCall(call))
  expect(reviewOf(call).known).toBe(true)
})

test("the reviews: the amount, the recipient, and what is spent", () => {
  const keep = reviewOf(unhex(byCall("Balances.transfer_keep_alive").bytes))
  expect(keep.title).toBe(`Send 1.5 SILT to ${OTHER}`)
  expect(keep.spendSilt).toBe(1_500_000_000n)
  expect(keep.notes).not.toContain(CLOSING_NOTE)
  const death = reviewOf(unhex(byCall("Balances.transfer_allow_death").bytes))
  expect(death.title).toBe(`Send 0.000000001 SILT to ${OTHER}`)
  expect(death.spendSilt).toBe(1n)
})

test("W7: allow_death carries the closing note", () => {
  const death = reviewOf(unhex(byCall("Balances.transfer_allow_death").bytes))
  expect(death.notes).toEqual([CLOSING_NOTE])
  expect(CLOSING_NOTE).toMatch(/^This account can be closed/)
})

test("W7: a site's unseen dest gets the stop, and only the person's tick passes it", async () => {
  for (const c of cases) {
    const call = rt.decodeCall(unhex(c.bytes)) as DecodedCall
    expect(destinationsOf(call), c.call).toEqual([OTHER])
    const cleared = { own: [], isMainnet: true }
    await expect(assertRecipientsCleared(emptyChain, call, cleared), c.call).rejects.toThrow()
    await expect(
      assertRecipientsCleared(emptyChain, call, { ...cleared, confirmed: [OTHER] })
    ).resolves.toBeUndefined()
    await expect(
      assertRecipientsCleared(emptyChain, call, { ...cleared, own: [OTHER] })
    ).resolves.toBeUndefined()
  }
})
