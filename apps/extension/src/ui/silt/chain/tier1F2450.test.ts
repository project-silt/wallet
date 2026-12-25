// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch F2: SubtensorModule.burned_register under W7's option (c). The call names
// no price, so: (1) the subnet's current burn is read for the review and shown as a loss; (2) its
// MaxBurn is shown as how far the price could rise, not as a guarantee; (3) it isn't signed if
// the free balance is below the burn plus the fee; (4) a siltcli vector and a test for each.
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
import { type DecodedCall, describeCall } from "./describe"
import { nodeCore } from "./fixtures/runtime"
import { burnedRegisterNetuid, neuronBurn } from "./reads"
import type { RecipientCore } from "./recipients"
import { feeShortfall } from "./tx"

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

const HOTKEY = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const NAME = "SubtensorModule.burned_register"
const SILT = 1_000_000_000n
const cases: Vector[] = vectors.cases.filter((c: Vector) => c.call === NAME)
const bytes = () => unhex(cases[0].bytes)
const site = (args: Record<string, unknown>) => ({
  pallet: "SubtensorModule",
  method: "burned_register",
  args,
})
const price = { netuid: 8, burn: 3n * SILT, maxBurn: 100n * SILT }
const reviewOf = (call: Uint8Array, neuronBurn: typeof price | null = price) =>
  describeCall(rt.decodeCall(call) as DecodedCall, {
    fromSite: true,
    neuronBurn: neuronBurn ?? undefined,
  })
/** a chain whose Burn and MaxBurn for each subnet are given, read through the real reader */
const chainWith = (burn: unknown, maxBurn: unknown) =>
  ({
    storageOrDefault: async (_p: string, item: string, [netuid]: number[]) =>
      netuid === 8 ? (item === "Burn" ? burn : item === "MaxBurn" ? maxBurn : null) : null,
  }) as unknown as SiltClient

test("the vector is siltcli's, at the reviewed spec", () => {
  expect(vectors.specVersion).toBe(508)
  expect(cases).toHaveLength(1)
  expect(cases[0].params).toEqual({ netuid: 8, hotkey: HOTKEY })
})

test("fail-first: a site may ask for it, and capabilities() lists it", () => {
  expect(isDappCall(site(cases[0].params))).toBe(true)
  expect(dappCallNames()).toContain(NAME)
})

test("fail-first: its shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), [NAME])
  expect(REVIEWED_SHAPES[NAME]).toEqual([shapes[NAME]])
})

test("the other ways to register stay refused", () => {
  for (const method of [
    "register",
    "pow_register",
    "root_register",
    "register_network_with_identity",
  ])
    expect(isDappCall({ pallet: "SubtensorModule", method, args: {} }), method).toBe(false)
})

test("the wallet composes siltcli's very bytes", () => {
  const args = composeSiteCall(rt, site(cases[0].params), core as unknown as RecipientCore, false)
  expect(hex(rt.composeCall("SubtensorModule", "burned_register", args))).toBe(cases[0].bytes)
})

test("the signed transaction decodes to the call reviewed", () => {
  const call = bytes()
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

test("W7 (c) 1: the current burn, read for the review, shown as a loss", () => {
  const r = reviewOf(bytes())
  expect(r.title).toBe(`Register hotkey ${HOTKEY} on SN8`)
  expect(r.lines).toEqual([
    ["Subnet", "SN8"],
    ["Hotkey", HOTKEY],
    ["Burn", "3 SILT (current price)"],
    ["Could rise to", "100 SILT"],
  ])
  expect(r.spendSilt).toBe(3n * SILT)
  expect(r.notes[0]).toBe("The burn is destroyed. It is not refunded.")
})

test("W7 (c) 1: no price read, or one read for another subnet, and it isn't signed", () => {
  expect(reviewOf(bytes(), null).known).toBe(false)
  expect(reviewOf(bytes(), { ...price, netuid: 9 }).known).toBe(false)
})

test("W7 (c) 2: MaxBurn as how far it could rise, never a guarantee", () => {
  const notes = reviewOf(bytes()).notes.join(" ")
  expect(notes).toContain(
    "Silt may charge up to 100 SILT if the price rises before this lands. The subnet owner can change this cap."
  )
  expect(notes).not.toMatch(/guarantee|never more than|at most/i)
  // a cap below today's price says today's price
  const low = reviewOf(bytes(), { ...price, maxBurn: SILT })
  expect(Object.fromEntries(low.lines)["Could rise to"]).toBe("3 SILT")
})

test("W7 (c) 3: not signed when free SILT is below the burn plus the fee", () => {
  const fee = 2_000_000n
  const spend = reviewOf(bytes()).spendSilt
  expect(feeShortfall(3n * SILT + fee, fee, spend)).toBe(0n)
  expect(feeShortfall(3n * SILT + fee - 1n, fee, spend)).toBeGreaterThan(0n)
})

test("the price is read from Burn and MaxBurn for that subnet, or not at all", async () => {
  expect(await neuronBurn(chainWith(3n * SILT, 100n * SILT), 8)).toEqual(price)
  expect(await neuronBurn(chainWith("3000000000", 100), 8)).toEqual({
    netuid: 8,
    burn: 3n * SILT,
    maxBurn: 100n,
  })
  await expect(neuronBurn(chainWith(null, 100n), 8)).rejects.toThrow()
  await expect(neuronBurn(chainWith(3n, null), 8)).rejects.toThrow()
  await expect(neuronBurn(chainWith(3n, 100n), 9)).rejects.toThrow()
})

test("the review asks for the price only for burned_register, by its subnet", () => {
  expect(burnedRegisterNetuid(rt.decodeCall(bytes()) as DecodedCall)).toBe(8)
  const other = rt.composeCall("SubtensorModule", "start_call", { netuid: 8 }) as Uint8Array
  expect(burnedRegisterNetuid(rt.decodeCall(other) as DecodedCall)).toBeUndefined()
  expect(burnedRegisterNetuid(undefined)).toBeUndefined()
})
