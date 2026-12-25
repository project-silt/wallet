// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 diff 03b: a developer call in the wallet window. It is composed with the node's runtime
// and checked against the developer policy again there; its review is built from the wallet's
// own decoding of the bytes it signs, every value in full, one batch level deep.
import { expect, test } from "vitest"
import { DEVELOPER_NOTE, type DecodedCall, describeDeveloperCall } from "./chain/describe"
import { nposRuntime } from "./chain/fixtures/runtime"
import { composeSiteCall, type SiteRuntime } from "./siteCall"

const rt = nposRuntime("testnet-502") as unknown as SiteRuntime
// recipients aren't what these tests are about: every address counts as a Silt one
const core = { ss58Decode: () => new Uint8Array(32) } as never

const remark = { pallet: "System", method: "remark", args: { remark: "0x0102" } }
const commit = {
  pallet: "Commitments",
  method: "set_commitment",
  args: { netuid: "3", info: { fields: [] } },
}
const batch = (...calls: unknown[]) => ({
  pallet: "Utility",
  method: "batch_all",
  args: { calls },
})
const decode = (call: Parameters<typeof composeSiteCall>[1]) => {
  const args = composeSiteCall(rt, call, core, true)
  return rt.decodeCall(rt.composeCall(call.pallet, call.method, args)) as DecodedCall
}

test("a one-level batch composes, and reads back call by call", () => {
  const decoded = decode(batch(remark, commit) as never)
  const calls = decoded.call_args[0].value as DecodedCall[]
  expect(calls.map((c) => `${c.call_module}.${c.call_function}`)).toEqual([
    "System.remark",
    "Commitments.set_commitment",
  ])
})

test("the window checks the developer policy again, with its own runtime", () => {
  const stake = { pallet: "SubtensorModule", method: "transfer_stake", args: {} }
  expect(() => composeSiteCall(rt, stake as never, core, true)).toThrow(/doesn't sign/)
  const two = batch({ pallet: "Utility", method: "batch", args: { calls: [remark] } })
  expect(() => composeSiteCall(rt, two as never, core, true)).toThrow(/inside a batch/)
})

test("an extra argument, in the call or in a batched call, is refused", () => {
  const extra = { ...remark, args: { ...remark.args, more: 1 } }
  expect(() => composeSiteCall(rt, extra as never, core, true)).toThrow(/Unknown argument more/)
  expect(() => composeSiteCall(rt, batch(extra) as never, core, true)).toThrow(/Unknown argument/)
})

test("not a developer call: a batch isn't turned into calls (the site table as before)", () => {
  expect(() => composeSiteCall(rt, batch(remark) as never, core, false)).toThrow()
})

test("the review: every value in full, from the decoded bytes", () => {
  const decoded = decode(commit as never)
  const d = describeDeveloperCall(decoded)
  expect(d.known).toBe(true)
  expect(d.title).toBe("Developer call: Commitments.set_commitment")
  expect(d.notes[0]).toBe(DEVELOPER_NOTE)
  // each line is the decoded argument, its type, and its value as the wallet read it
  expect(d.lines).toEqual(
    decoded.call_args.map((a) => [
      `${a.name} (${a.type})`,
      JSON.stringify(a.value, (_k, x) => (typeof x === "bigint" ? x.toString() : x)),
    ])
  )
  // the page's "3" is the number 3 the chain will read
  expect(d.lines[0][1]).toBe("3")
})

test("a call with a screen of its own keeps it, marked as a developer call", () => {
  const chill = { pallet: "Staking", method: "chill", args: {} }
  const d = describeDeveloperCall(decode(chill as never))
  expect(d.known).toBe(true)
  expect(d.title).not.toMatch(/^Developer call/)
  expect(d.notes[0]).toBe(DEVELOPER_NOTE)
})

test("a batch: each step from the decoded bytes; all or nothing said plainly", () => {
  const d = describeDeveloperCall(decode(batch(remark, commit) as never))
  expect(d.known).toBe(true)
  expect(d.title).toBe("Developer batch of 2 calls")
  expect(d.lines.filter(([k]) => /^Step /.test(k)).map(([, v]) => v)).toEqual([
    "Developer call: System.remark",
    "Developer call: Commitments.set_commitment",
  ])
  expect(d.notes[0]).toMatch(/If one fails, none of them happen/)
})

test("decoded two deep: not described, so not signed", () => {
  // composed directly, past the policy, as a hostile node or page might present it
  const inner = { Utility: { batch: { calls: [{ System: { remark: { remark: "0x01" } } }] } } }
  const bytes = rt.composeCall("Utility", "batch_all", { calls: [inner] })
  const d = describeDeveloperCall(rt.decodeCall(bytes) as DecodedCall)
  expect(d.known).toBe(false)
})
