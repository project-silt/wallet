// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch F1: Commitments.set_commitment_to, plain data only. A site sends the data
// as 0x-hex in its exact chain form; the review reads it from the call's raw bytes, shows it as
// text when it is UTF-8 and as bytes otherwise, saying which, with the target (subnet, mechanism,
// channel, hotkey) and the most it may burn. Hashes, timelocked data and several pieces are
// refused. For each case: a site may ask for it; its shape is the one reviewed at spec 508; the
// wallet composes exactly siltcli 2.0's bytes; the signed transaction decodes back to the call.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { type DecodedCall, describeCall, OPERATOR_NOTE } from "./describe"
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
const NAME = "Commitments.set_commitment_to"
const cases: Vector[] = vectors.cases.filter((c: Vector) => c.call === NAME)
const site = (args: Record<string, unknown>) => ({
  pallet: "Commitments",
  method: "set_commitment_to",
  args,
})
const fromSite = (args: Record<string, unknown>) => {
  const a = composeSiteCall(rt, site(args), core as unknown as RecipientCore, false)
  return rt.composeCall("Commitments", "set_commitment_to", a) as Uint8Array
}
const read = (bytes: Uint8Array) => {
  const d = rt.decodeCall(bytes) as DecodedCall
  d.exact_bytes = exactBytes(rt, bytes, d.call_args)
  return d
}
const reviewOf = (bytes: Uint8Array) => {
  try {
    return describeCall(read(bytes), { fromSite: true })
  } catch {
    return { known: false } as ReturnType<typeof describeCall>
  }
}
const base = { netuid: 8, mecid: 0, channel: 0, hotkey: HOTKEY, max_burn: 0 }
const direct = (info: unknown) =>
  rt.composeCall("Commitments", "set_commitment_to", { ...base, info }) as Uint8Array
const utf8 = (s: string) => hex(new TextEncoder().encode(s))
const line = (bytes: Uint8Array, label: string) =>
  Object.fromEntries(reviewOf(bytes).lines ?? [])[label]

test("the vectors are siltcli's, at the reviewed spec, and cover batch F1", () => {
  expect(vectors.specVersion).toBe(508)
  expect(cases).toHaveLength(5)
})

test("fail-first: a site may ask for it, and capabilities() lists it", () => {
  for (const c of cases) expect(isDappCall(site(c.params))).toBe(true)
  expect(dappCallNames()).toContain(NAME)
})

test("fail-first: its shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), [NAME])
  expect(REVIEWED_SHAPES[NAME]).toEqual([shapes[NAME]])
})

test("the rest of Commitments stays refused", () => {
  for (const method of ["set_commitment", "set_max_space", "set_commit_burn", "reveal"])
    expect(isDappCall({ pallet: "Commitments", method, args: {} }), method).toBe(false)
})

test.each(
  cases.map((c) => [JSON.stringify(c.siltcli.fields).slice(0, 70), c] as const)
)("the wallet composes siltcli's very bytes from what a site sends: %s", (_f, c) => {
  expect(hex(fromSite(c.params))).toBe(c.bytes)
})

test.each(
  cases.map((c) => [JSON.stringify(c.siltcli.fields).slice(0, 70), c] as const)
)("the signed transaction decodes to the call reviewed: %s", (_f, c) => {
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

test("the reviews: the data plainly, the target, the most it may burn", () => {
  const [hello, hexText, bytes, big, clear] = cases.map((c) => unhex(c.bytes))
  const r = reviewOf(hello)
  expect(r.title).toBe(`Publish a commitment for hotkey ${HOTKEY} on SN8`)
  expect(r.lines).toEqual([
    ["Subnet", "SN8"],
    ["Mechanism", "0"],
    ["Channel", "0"],
    ["Hotkey", HOTKEY],
    ["Data (text)", '"hello silt" (10 bytes)'],
    ["Burn, at most", "0.5 SILT"],
  ])
  expect(r.spendSilt).toBe(500_000_000n)
  expect(r.notes[0]).toBe(OPERATOR_NOTE)
  expect(r.notes.join(" ")).toMatch(/at most 0\.5 SILT, and destroys it/)
  expect(line(hexText, "Mechanism")).toBe("1")
  expect(line(hexText, "Channel")).toBe("3")
  expect(reviewOf(hexText).notes.join(" ")).toMatch(/has a burn, Silt refuses this/)
  expect(reviewOf(hexText).spendSilt).toBe(0n)
  expect(line(big, "Data (text)")).toBe(`"${"x".repeat(200)}" (200 bytes)`)
  expect(line(big, "Burn, at most")).toBe("2 SILT")
  expect(reviewOf(clear).title).toBe(`Clear the commitment of hotkey ${HOTKEY} on SN8`)
  expect(line(clear, "Data")).toBe("None: clears this channel")
  void bytes
})

test("fail-first: text that looks like hex and the bytes it spells are never confused", () => {
  const [, hexText, bytes] = cases.map((c) => unhex(c.bytes))
  expect(line(hexText, "Data (text)")).toBe('"0x01ab" (6 bytes)')
  expect(line(hexText, "Data (bytes)")).toBeUndefined()
  expect(line(bytes, "Data (bytes)")).toBe("0x01ab (2 bytes)")
  expect(line(bytes, "Data (text)")).toBeUndefined()
  // the long form too, where the decoder shows UTF-8 as text
  const long = utf8(`0x41${"0".repeat(140)}`)
  const call = fromSite({ ...base, info: { fields: [{ BigRaw: long }] } })
  expect(line(call, "Data (text)")).toBe(`"0x41${"0".repeat(140)}" (144 bytes)`)
  const raw = `0x${"ff".repeat(130)}`
  expect(line(fromSite({ ...base, info: { fields: [{ BigRaw: raw }] } }), "Data (bytes)")).toBe(
    `${raw} (130 bytes)`
  )
})

test("hidden characters in text data are shown as escapes", () => {
  const call = fromSite({ ...base, info: { fields: [{ Raw6: utf8("a\u202Ebc") }] } })
  expect(line(call, "Data (text)")).toBe('"a\\u{202E}bc" (6 bytes)')
})

test("fail-first: a site's data must be one plain piece, as 0x-hex of its own length", () => {
  const bad: unknown[] = [
    undefined,
    { fields: "x" },
    { fields: [{ Raw5: "hello" }] },
    { fields: [{ Raw3: "0x01ab" }] },
    { fields: [{ BigRaw: "0x01ab" }] },
    { fields: [{ Raw2: "0x01ab", Raw1: "0x01" }] },
    { fields: [{ Raw2: "0x01ab" }, { Raw1: "0x01" }] },
    { fields: [{ Sha256: `0x${"11".repeat(32)}` }] },
    { fields: [{ TimelockEncrypted: { encrypted: "0x01", reveal_round: 5 } }] },
    { fields: [{ ResetBondsFlag: null }] },
    { fields: [{ Raw0: "0x" }] },
  ]
  for (const info of bad) expect(() => fromSite({ ...base, info }), JSON.stringify(info)).toThrow()
})

test("refused in review: hashes, timelocked data, several pieces, data not read exactly", () => {
  expect(reviewOf(direct({ fields: [{ Sha256: `0x${"11".repeat(32)}` }] })).known).toBe(false)
  expect(
    reviewOf(direct({ fields: [{ TimelockEncrypted: { encrypted: "0x01", reveal_round: 5 } }] }))
      .known
  ).toBe(false)
  expect(reviewOf(direct({ fields: [{ Raw1: "0x01" }, { Raw1: "0x02" }] })).known).toBe(false)
  expect(reviewOf(direct({ fields: [{ ResetBondsFlag: null }] })).known).toBe(false)
  const decodedOnly = rt.decodeCall(unhex(cases[0].bytes)) as DecodedCall
  expect(describeCall(decodedOnly, { fromSite: true }).known).toBe(false)
})
