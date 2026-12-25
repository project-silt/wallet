// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, batch B: publishing a node's endpoints (serve_axon and its reset form,
// serve_axon_tls, serve_prometheus, set_service). For each: a site may ask for it; its shape is
// the one reviewed at spec 508; the wallet composes exactly siltcli 2.0's bytes
// (fixtures/tier1-vectors-508.json); the signed transaction decodes back to the very call; the
// review carries the operator warning. Byte fields come from the raw bytes (exactBytes.ts), so
// the certificate is always hex and the url is checked as the bytes signed (W7).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames, isDappCall } from "@common/siltDapp"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { type DecodedCall, describeCall, ipText, OPERATOR_NOTE, serviceUrl } from "./describe"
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

const BATCH_B = [
  "SubtensorModule.serve_axon",
  "SubtensorModule.serve_axon_tls",
  "SubtensorModule.serve_prometheus",
  "SubtensorModule.set_service",
]
const cases: Vector[] = vectors.cases.filter((c: Vector) => BATCH_B.includes(c.call))
const byOp = (op: string, i = 0) => cases.filter((c) => c.siltcli.op === op)[i]
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}
/** as review() reads it: decoded, with its byte fields from the raw bytes */
const read = (bytes: Uint8Array) => {
  const d = rt.decodeCall(bytes) as DecodedCall
  d.exact_bytes = exactBytes(rt, bytes, d.call_args)
  return d
}
const reviewOf = (bytes: Uint8Array) => describeCall(read(bytes), { fromSite: true })
const compose = (method: string, args: Record<string, unknown>) =>
  rt.composeCall("SubtensorModule", method, args) as Uint8Array
const AXON = {
  netuid: 8,
  version: 1,
  ip: 3405803783,
  port: 8091,
  ip_type: 4,
  protocol: 4,
  placeholder1: 0,
  placeholder2: 0,
}

test("the vectors are siltcli's, at the reviewed spec, and cover batch B", () => {
  expect(vectors.specVersion).toBe(508)
  expect(new Set(cases.map((c) => c.call))).toEqual(new Set(BATCH_B))
  expect(cases.map((c) => c.siltcli.op)).toContain("reset_axon")
  expect(cases).toHaveLength(7)
})

test("fail-first: a site may ask for each, and capabilities() lists it", () => {
  for (const c of cases) expect(isDappCall(site(c.call, c.params)), c.call).toBe(true)
  for (const name of BATCH_B) expect(dappCallNames()).toContain(name)
})

test("fail-first: each shape is reviewed at spec 508", () => {
  const shapes = callShapes(rt.registryJson(), BATCH_B)
  for (const name of BATCH_B) expect(REVIEWED_SHAPES[name], name).toEqual([shapes[name]])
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
  expect(review.notes[0]).toBe(OPERATOR_NOTE)
  expect(review.spendSilt).toBe(0n)
})

test("the reviews, in plain words", () => {
  const title = (op: string, i = 0) => reviewOf(unhex(byOp(op, i).bytes)).title
  expect(title("serve_axon")).toBe("Publish your axon at 203.0.113.7:8091 on SN8")
  expect(title("serve_axon", 1)).toBe("Publish your axon at [2001:db8::7]:8091 on SN8")
  expect(title("reset_axon")).toBe("Stop publishing your axon on SN8")
  expect(title("serve_axon_tls")).toBe("Publish your axon with TLS at 203.0.113.7:8443 on SN8")
  expect(title("serve_prometheus")).toBe("Publish your metrics address 203.0.113.7:9090 on SN8")
  expect(title("set_service")).toBe(`Publish a service for ${HOTKEY} on SN8`)
  expect(title("set_service", 1)).toBe(`Remove the service for ${HOTKEY} on SN8`)
  const tls = Object.fromEntries(reviewOf(unhex(byOp("serve_axon_tls").bytes)).lines)
  expect(tls.Certificate).toBe("33 bytes, algorithm byte 0x01")
  expect(tls["Certificate bytes"]).toBe(`0x01${"ab".repeat(32)}`)
  const svc = Object.fromEntries(reviewOf(unhex(byOp("set_service").bytes)).lines)
  expect(svc["Service url"]).toBe("https://miner.example/services.json")
  expect(svc.Length).toBe("35 bytes")
  const named = describeCall(read(unhex(byOp("serve_axon").bytes)), { symbol: () => "ORCA" })
  expect(named.title).toBe("Publish your axon at 203.0.113.7:8091 on ORCA (SN8)")
})

test("addresses: IPv4 and IPv6 as written, anything else refused", () => {
  expect(ipText(3405803783, 4)).toBe("203.0.113.7")
  expect(ipText(0, 4)).toBe("0.0.0.0")
  expect(ipText(BigInt("42540766411282592856903984951653826567"), 6)).toBe("2001:db8::7")
  expect(ipText(1n, 6)).toBe("::1")
  expect(ipText(0n, 6)).toBe("::")
  expect(ipText((1n << 112n) | 1n, 6)).toBe("1::1")
  expect(ipText(BigInt("0x20010db8000100000001000000000001"), 6)).toBe("2001:db8:1:0:1::1")
  expect(() => ipText(2n ** 32n, 4)).toThrow()
  expect(() => ipText(1, 5)).toThrow()
  expect(() => ipText(2n ** 128n, 6)).toThrow()
})

test("the certificate is its exact bytes, even when they read as text", () => {
  // the text "0x01": the decoder shows it as "0x01", the review must show 0x30783031
  const call = compose("serve_axon_tls", { ...AXON, certificate: "0x30783031" })
  expect((rt.decodeCall(call) as DecodedCall).call_args.at(-1)?.value).toBe("0x01")
  const lines = Object.fromEntries(reviewOf(call).lines)
  expect(lines["Certificate bytes"]).toBe("0x30783031")
  expect(lines.Certificate).toBe("4 bytes, algorithm byte 0x30")
})

test("without its exact bytes a certificate or url review is refused", () => {
  for (const op of ["serve_axon_tls", "set_service"]) {
    const d = rt.decodeCall(unhex(byOp(op).bytes)) as DecodedCall
    expect(describeCall(d).known, op).toBe(false)
  }
  const empty = compose("serve_axon_tls", { ...AXON, certificate: "0x" })
  expect(reviewOf(empty).known).toBe(false)
})

test("the service url: empty or http(s) only, nothing spaced or hidden, at most 256 bytes", () => {
  const b = (s: string) => hex(new TextEncoder().encode(s)) as `0x${string}`
  expect(serviceUrl(b(""))).toBe("")
  expect(serviceUrl(b("http://a.example"))).toBe("http://a.example")
  expect(serviceUrl(b(`https://a.example/${"x".repeat(256 - 18)}`))).toHaveLength(256)
  for (const bad of [
    "ftp://a.example",
    "javascript:alert(1)",
    "https://",
    "https:///x",
    "https://a.example/x y",
    "https://a.example/\tx",
    "https://a.example/\u200Bx",
    "https://a.example/\u202Ex",
    "https://a.example/\u0000",
    `https://a.example/${"x".repeat(256 - 17)}`,
    " https://a.example",
  ])
    expect(() => serviceUrl(b(bad)), JSON.stringify(bad)).toThrow()
  expect(() => serviceUrl("0xff" as `0x${string}`)).toThrow() // not UTF-8
  expect(() => serviceUrl(undefined)).toThrow()
  // and so the whole review refuses it
  const call = compose("set_service", { netuid: 8, hotkey: HOTKEY, url: b("ftp://a.example") })
  expect(reviewOf(call).known).toBe(false)
})

test("refused: unused fields that aren't 0, and an address type that isn't 4 or 6", () => {
  expect(reviewOf(compose("serve_axon", { ...AXON, placeholder1: 1 })).known).toBe(false)
  expect(reviewOf(compose("serve_axon", { ...AXON, placeholder2: 9 })).known).toBe(false)
  expect(reviewOf(compose("serve_axon", { ...AXON, ip_type: 5 })).known).toBe(false)
  expect(reviewOf(compose("serve_prometheus", { ...AXON, ip_type: 4, ip: 2 ** 32 })).known).toBe(
    false
  )
})

test("exact bytes: a field that doesn't match its raw bytes, or bytes left over, throw", () => {
  const call = unhex(byOp("serve_axon_tls").bytes)
  const d = rt.decodeCall(call) as DecodedCall
  const tampered = d.call_args.map((x) => (x.name === "port" ? { ...x, value: 1 } : x))
  expect(() => exactBytes(rt, call, tampered)).toThrow()
  expect(() => exactBytes(rt, new Uint8Array([...call, 0]), d.call_args)).toThrow()
  expect(() => exactBytes(rt, call.subarray(0, call.length - 1), d.call_args)).toThrow()
  expect(exactBytes(rt, call, d.call_args)).toEqual({ certificate: `0x01${"ab".repeat(32)}` })
})
