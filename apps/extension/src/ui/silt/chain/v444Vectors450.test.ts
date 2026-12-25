// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0: siltcli vectors for the 14 site calls reviewed up to 4.4.4 (order book, NPoS staking,
// alpha stake, subnet registration), as tier 1 has them. siltcli 2.0 builds each call and its
// codec encodes it at Silt mainnet's spec 508 and 510 (fixtures/v444-vectors.json, made by
// v444-vectors.py). The wallet composes the same call from a site's arguments and must get the
// very same bytes at both, and the review must read it.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { isDappCall } from "@common/siltDapp"
import { MAINNET_GENESIS } from "@common/siltReviewedShapes"
import { describe, expect, test } from "vitest"
import { composeSiteCall } from "../siteCall"
import { type DecodedCall, describeCall } from "./describe"
import { nodeCore } from "./fixtures/runtime"
import type { RecipientCore } from "./recipients"

const here = dirname(fileURLToPath(import.meta.url))
const core = nodeCore()
const runtimeAt = (spec: number) => {
  const info = JSON.parse(
    readFileSync(join(here, `fixtures/mainnet-${spec}-metadata.json`), "utf8")
  )
  const raw = gunzipSync(readFileSync(join(here, `fixtures/mainnet-${spec}-metadata.scale.gz`)))
  return new core.Runtime(
    new Uint8Array(raw.subarray(1 + [1, 2, 4][raw[1] & 3])),
    info.specVersion,
    info.transactionVersion,
    42
  )
}
const RT = { 508: runtimeAt(508), 510: runtimeAt(510) }

type Vector = { call: string; params: Record<string, unknown>; bytes: Record<string, string> }
const vectors = JSON.parse(readFileSync(join(here, "fixtures/v444-vectors.json"), "utf8"))
const cases: Vector[] = vectors.cases
const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}`
const site = (name: string, args: Record<string, unknown>) => {
  const [pallet, method] = name.split(".")
  return { pallet, method, args }
}

const CALLS_444 = [
  "OrderBook.place_offer",
  "OrderBook.update_offer",
  "OrderBook.cancel_offer",
  "Staking.bond",
  "Staking.bond_extra",
  "Staking.nominate",
  "Staking.unbond",
  "Staking.withdraw_unbonded",
  "Staking.chill",
  "Staking.set_payee",
  "Staking.payout_stakers",
  "SubtensorModule.stake_alpha",
  "SubtensorModule.unstake_alpha",
  "SubtensorModule.register_network",
]

test("the vectors cover all 14 calls, from Silt mainnet, at 508 and 510", () => {
  expect([...new Set(cases.map((c) => c.call))].sort()).toEqual([...CALLS_444].sort())
  expect(vectors.genesis).toBe(MAINNET_GENESIS)
  expect(vectors.specVersions).toEqual([508, 510])
  expect(vectors.siltcli).toMatch(/^[0-9a-f]{40}$/)
})

describe.each([508, 510] as const)("spec %i", (spec) => {
  const rt = RT[spec]
  test.each(
    cases.map((c, i) => [`${i} ${c.call}`, c] as const)
  )("%s: the wallet composes siltcli's bytes", (_n, c) => {
    const call = site(c.call, c.params)
    expect(isDappCall(call)).toBe(true)
    const args = composeSiteCall(rt, call, core as unknown as RecipientCore, false)
    const [pallet, method] = c.call.split(".")
    expect(hex(rt.composeCall(pallet, method, args))).toBe(c.bytes[String(spec)])
  })
})

test("each decodes to a call the review knows", () => {
  for (const c of cases) {
    const decoded = RT[510].decodeCall(
      new Uint8Array(Buffer.from(c.bytes["510"].slice(2), "hex"))
    ) as DecodedCall
    expect(`${decoded.call_module}.${decoded.call_function}`).toBe(c.call)
    // update_offer is reviewed with the order it changes, as the review reads it first (WB-5):
    // the vectors' offer 42, an open sell of 3 alpha on subnet 8 at 0.07 (v444-vectors.py)
    const offer = {
      id: 42n,
      netuid: 8,
      side: "Sell" as const,
      amount: 3_000_000_000n,
      price: { n: 7, d: 100 },
      stakeTo: null,
    }
    // and register_network with the price it burns now, read first too (WB-9)
    const registrationBurn = 100_000_000_000n
    expect(describeCall(decoded, { fromSite: true, offer, registrationBurn }).known, c.call).toBe(
      true
    )
  }
})
