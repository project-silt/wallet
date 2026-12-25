// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch D: set_identity and set_subnet_identity (text fields a site sends as text,
// which the wallet writes as UTF-8 itself, W7), and move_stake within one subnet. For each: a site
// may ask for it; its shape is the one reviewed at spec 508; the wallet composes exactly siltcli
// 2.0's bytes; the signed transaction decodes back to the very call; the review shows every field
// from its exact bytes. Also W7 C-1: a site's validate says what validating ends.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall, TEXT_ARGS } from "../siteCall"
import { type DecodedCall, describeCall, identityText, VALIDATE_ENDS } from "./describe"
import { exactBytes } from "./exactBytes"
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

const OTHER = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"
const BATCH_D = [
  "SubtensorModule.set_identity",
  "SubtensorModule.set_subnet_identity",
  "SubtensorModule.move_stake",
]
const cases: Vector[] = vectors.cases.filter((c: Vector) => BATCH_D.includes(c.call))
const byOp = (op: string, i = 0) => cases.filter((c) => c.siltcli.op === op)[i]
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}
/** what a site sends: identity fields as text (every one, empty ones included), else the params */
const siteArgs = (c: Vector) => {
  const text = TEXT_ARGS[c.call]
  if (!text) return c.params
  const args: Record<string, unknown> = Object.fromEntries(text.map((k) => [k, ""]))
  for (const [k, v] of Object.entries(c.siltcli.fields)) args[k] = v
  return args
}
const composeFrom = (name: string, args: Record<string, unknown>) => {
  const a = composeSiteCall(rt, site(name, args), core as unknown as RecipientCore, false)
  const [pallet, method] = name.split(".")
  return rt.composeCall(pallet, method, a) as Uint8Array
}
const read = (bytes: Uint8Array) => {
  const d = rt.decodeCall(bytes) as DecodedCall
  d.exact_bytes = exactBytes(rt, bytes, d.call_args)
  return d
}
const reviewOf = (bytes: Uint8Array, fromSite = true) => describeCall(read(bytes), { fromSite })
const identity = (fields: Record<string, string>) =>
  composeFrom("SubtensorModule.set_identity", {
    ...Object.fromEntries(TEXT_ARGS["SubtensorModule.set_identity"].map((k) => [k, ""])),
    ...fields,
  })
const move = (args: Record<string, unknown>) =>
  rt.composeCall("SubtensorModule", "move_stake", {
    origin_hotkey: HOTKEY,
    destination_hotkey: OTHER,
    origin_netuid: 8,
    destination_netuid: 8,
    alpha_amount: 250_000_000n,
    ...args,
  }) as Uint8Array

test("the vectors are siltcli's, at the reviewed spec, and cover batch D", () => {
  expect(vectors.specVersion).toBe(508)
  expect(new Set(cases.map((c) => c.call))).toEqual(new Set(BATCH_D))
  expect(cases).toHaveLength(4)
})

test("fail-first: a site may ask for each, and capabilities() lists it", () => {
  for (const c of cases) expect(isDappCall(site(c.call, siteArgs(c))), c.call).toBe(true)
  for (const name of BATCH_D) expect(dappCallNames()).toContain(name)
})

test("fail-first: each shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), BATCH_D)
  for (const name of BATCH_D) expect(REVIEWED_SHAPES[name], name).toEqual([shapes[name]])
})

test.each(
  cases.map((c) => [c.siltcli.op, JSON.stringify(c.siltcli.fields).slice(0, 60), c] as const)
)("the wallet composes siltcli's very bytes from what a site sends: %s %s", (_op, _f, c) => {
  expect(hex(composeFrom(c.call, siteArgs(c)))).toBe(c.bytes)
})

test("fail-first W7: an all-digit name stays text, and text that looks like hex stays text", () => {
  const c = byOp("set_identity", 1)
  expect(c.siltcli.fields).toEqual({ name: "12345", description: "0x41" })
  expect(hex(composeFrom(c.call, siteArgs(c)))).toBe(c.bytes)
  const lines = Object.fromEntries(reviewOf(unhex(c.bytes)).lines)
  expect(lines.Name).toBe("12345 (5 bytes)")
  expect(lines.Description).toBe("0x41 (4 bytes)")
})

test("fail-first: an identity field that isn't text is refused", () => {
  for (const name of [12345, 12345n, null, ["a"], { x: 1 }])
    expect(() => identity({ name } as never), String(name)).toThrow(/must be text/)
  expect(
    () => composeFrom("SubtensorModule.set_identity", { name: "a" }) // the other fields left out
  ).toThrow()
})

test.each(
  cases.map((c) => [c.siltcli.op, JSON.stringify(c.siltcli.fields).slice(0, 60), c] as const)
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
  const id = reviewOf(unhex(byOp("set_identity").bytes))
  expect(id.title).toBe('Set this account\'s public profile to "Silt Validator"')
  expect(id.lines).toEqual([
    ["Name", "Silt Validator (14 bytes)"],
    ["Website", "https://validator.example (25 bytes)"],
    ["GitHub", "https://github.com/example/validator (36 bytes)"],
    ["Image", "Empty: clears it"],
    ["Discord", "silt-validator (14 bytes)"],
    ["Description", "Runs a validator on Silt. Écrit en UTF-8. (42 bytes)"],
    ["More", "Empty: clears it"],
  ])
  expect(id.notes.join(" ")).toMatch(/public and stays in Silt's history/)
  const sub = reviewOf(unhex(byOp("set_subnet_identity").bytes))
  expect(sub.title).toBe('Set the public profile of SN8 to "Orca"')
  expect(sub.lines[0]).toEqual(["Subnet", "SN8"])
  expect(sub.notes[0]).toMatch(/Only the subnet's owner/)
  const mv = reviewOf(unhex(byOp("move_stake").bytes))
  expect(mv.title).toBe(`Move 0.25 SN8 of stake from ${HOTKEY} to ${OTHER}`)
  expect(mv.notes).toEqual([
    "The stake stays yours and on this subnet. Only the validator it's behind changes.",
  ])
})

test("identity text: hidden characters shown as escapes; not UTF-8, no bytes or no name refused", () => {
  const sneaky = reviewOf(identity({ name: "Silt\u202Eetadilav" }))
  expect(sneaky.title).toBe('Set this account\'s public profile to "Silt\\u{202E}etadilav"')
  const bad = rt.composeCall("SubtensorModule", "set_identity", {
    name: "0xff",
    url: "0x",
    github_repo: "0x",
    image: "0x",
    discord: "0x",
    description: "0x",
    additional: "0x",
  }) as Uint8Array
  expect(reviewOf(bad).known).toBe(false)
  expect(() => identityText("0xc080" as `0x${string}`)).toThrow()
  expect(describeCall(rt.decodeCall(unhex(byOp("set_identity").bytes)) as DecodedCall).known).toBe(
    false
  )
  expect(reviewOf(identity({ name: "" })).known).toBe(false)
})

test("move_stake: one subnet only, and to another validator", () => {
  expect(reviewOf(move({ destination_netuid: 9 })).known).toBe(false)
  expect(reviewOf(move({ destination_hotkey: HOTKEY })).known).toBe(false)
  expect(reviewOf(move({})).known).toBe(true)
})

test("W7 C-1: a site's validate says nominating stops and unstaking waits 28 rounds", () => {
  const call = unhex(vectors.cases.find((c: Vector) => c.call === "Staking.validate").bytes)
  expect(reviewOf(call).notes).toContain(VALIDATE_ENDS)
  expect(VALIDATE_ENDS).toMatch(/nominates, that stops/)
  expect(VALIDATE_ENDS).toMatch(/waits 28 daily reward rounds/)
  expect(reviewOf(call, false).notes).not.toContain(VALIDATE_ENDS)
})
