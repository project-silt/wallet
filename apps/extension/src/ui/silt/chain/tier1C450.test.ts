// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch C: Staking.validate from a site, start_call, try_associate_hotkey and
// set_mechanism_weights (the plain form only). For each: a site may ask for it; its shape is the
// one reviewed at spec 508; the wallet composes exactly siltcli 2.0's bytes; the signed
// transaction decodes back to the very call; the review says it plainly. Also W7 B-1: the
// set_service review says who may publish a service.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { type DecodedCall, describeCall, OPERATOR_NOTE, SERVICE_WHO } from "./describe"
import { exactBytes } from "./exactBytes"
import { nodeCore } from "./fixtures/runtime"
import { destinationsOf, type RecipientCore } from "./recipients"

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

const BATCH_C = [
  "Staking.validate",
  "SubtensorModule.start_call",
  "SubtensorModule.try_associate_hotkey",
  "SubtensorModule.set_mechanism_weights",
]
const cases: Vector[] = vectors.cases.filter((c: Vector) => BATCH_C.includes(c.call))
const byOp = (op: string, i = 0) => cases.filter((c) => c.siltcli.op === op)[i]
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}
const read = (bytes: Uint8Array) => {
  const d = rt.decodeCall(bytes) as DecodedCall
  d.exact_bytes = exactBytes(rt, bytes, d.call_args)
  return d
}
const reviewOf = (bytes: Uint8Array, fromSite = true) => describeCall(read(bytes), { fromSite })
const weights = (args: Record<string, unknown>) =>
  rt.composeCall("SubtensorModule", "set_mechanism_weights", {
    netuid: 8,
    mecid: 0,
    version_key: 0,
    ...args,
  }) as Uint8Array

test("the vectors are siltcli's, at the reviewed spec, and cover batch C", () => {
  expect(vectors.specVersion).toBe(508)
  expect(new Set(cases.map((c) => c.call))).toEqual(new Set(BATCH_C))
  expect(cases).toHaveLength(6)
})

test("fail-first: a site may ask for each, and capabilities() lists it", () => {
  for (const c of cases) expect(isDappCall(site(c.call, c.params)), c.call).toBe(true)
  for (const name of BATCH_C) expect(dappCallNames()).toContain(name)
})

test("fail-first: each shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), BATCH_C)
  for (const name of BATCH_C) expect(REVIEWED_SHAPES[name], name).toEqual([shapes[name]])
})

test("only the plain weights call: the timelocked and _for forms stay refused", () => {
  for (const method of [
    "commit_timelocked_mechanism_weights",
    "set_mechanism_weights_for",
    "commit_timelocked_mechanism_weights_for",
    "set_weights",
    "commit_weights",
  ])
    expect(isDappCall(site(`SubtensorModule.${method}`, {})), method).toBe(false)
})

test.each(
  cases.map((c) => [c.siltcli.op, JSON.stringify(c.siltcli.fields), c] as const)
)("the wallet composes siltcli's very bytes: %s %s", (_op, _f, c) => {
  const args = composeSiteCall(rt, site(c.call, c.params), core as unknown as RecipientCore, false)
  const [pallet, method] = c.call.split(".")
  expect(hex(rt.composeCall(pallet, method, args))).toBe(c.bytes)
})

test.each(
  cases.map((c) => [c.siltcli.op, JSON.stringify(c.siltcli.fields), c] as const)
)("the signed transaction decodes to the call reviewed: %s %s", (_op, _f, c) => {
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
  const review = reviewOf(call)
  expect(review.known).toBe(true)
  expect(review.spendSilt).toBe(0n)
})

test("the reviews, in plain words", () => {
  const title = (op: string, i = 0) => reviewOf(unhex(byOp(op, i).bytes)).title
  expect(title("validate")).toBe("Offer to validate with 5% commission")
  expect(title("validate", 1)).toBe("Offer to validate with 0% commission")
  expect(title("validate", 2)).toBe("Offer to validate with 12.5% commission")
  expect(Object.fromEntries(reviewOf(unhex(byOp("validate", 1).bytes)).lines)["New stakers"]).toBe(
    "blocked"
  )
  expect(title("start_call")).toBe("Start subnet SN8")
  expect(title("associate_hotkey")).toBe(`Link hotkey ${HOTKEY} to this account`)
  expect(title("set_weights")).toBe("Set weights for 3 miners on SN8")
  const w = reviewOf(unhex(byOp("set_weights").bytes))
  expect(w.lines).toEqual([
    ["Subnet", "SN8"],
    ["Mechanism", "0"],
    ["Version key", "7"],
    ["UID 0", "65535 (50.00%)"],
    ["UID 1", "39321 (30.00%)"],
    ["UID 2", "26214 (20.00%)"],
  ])
})

test("operator warning: on every batch C call from a site except linking a hotkey", () => {
  for (const op of ["validate", "start_call", "set_weights"])
    expect(reviewOf(unhex(byOp(op).bytes)).notes[0], op).toBe(OPERATOR_NOTE)
  // the wallet's own validator screen keeps its review as in 4.4.4
  expect(reviewOf(unhex(byOp("validate").bytes), false).notes).not.toContain(OPERATOR_NOTE)
})

test("linking a hotkey gets the unseen-address stop on the hotkey", () => {
  const call = rt.decodeCall(unhex(byOp("associate_hotkey").bytes)) as DecodedCall
  expect(destinationsOf(call)).toEqual([HOTKEY])
})

test("refused: commission over 100%", () => {
  const over = rt.composeCall("Staking", "validate", {
    prefs: { commission: 1_000_000_001, blocked: false },
  }) as Uint8Array
  expect(reviewOf(over).known).toBe(false)
  const full = rt.composeCall("Staking", "validate", {
    prefs: { commission: 1_000_000_000, blocked: false },
  }) as Uint8Array
  expect(reviewOf(full).title).toBe("Offer to validate with 100% commission")
})

test("refused: weights that don't match their miners, none, a miner twice, too many", () => {
  expect(reviewOf(weights({ dests: [0, 1], weights: [5] })).known).toBe(false)
  expect(reviewOf(weights({ dests: [], weights: [] })).known).toBe(false)
  expect(reviewOf(weights({ dests: [3, 3], weights: [1, 2] })).known).toBe(false)
  const many = Array.from({ length: 2501 }, (_, i) => i)
  expect(reviewOf(weights({ dests: many, weights: many })).known).toBe(false)
  const most = many.slice(0, 2500)
  expect(reviewOf(weights({ dests: most, weights: most })).known).toBe(true)
})

test("W7 B-1: the service review says who may publish one, and that a refusal costs the fee", () => {
  const b = (s: string) => hex(new TextEncoder().encode(s))
  for (const url of ["https://a.example", ""]) {
    const call = rt.composeCall("SubtensorModule", "set_service", {
      netuid: 8,
      hotkey: HOTKEY,
      url: b(url),
    }) as Uint8Array
    expect(reviewOf(call).notes, url).toContain(SERVICE_WHO)
  }
  expect(SERVICE_WHO).toMatch(/validator permit/)
  expect(SERVICE_WHO).toMatch(/subnet owner's hotkey/)
  expect(SERVICE_WHO).toMatch(/fee is still taken/)
})
