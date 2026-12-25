// SPDX-License-Identifier: GPL-3.0-or-later
// W7 on 4.5.0 tier 1 batch A. DISPUTE-1: dispute_coldkey_swap freezes the account, and once Silt
// has no Root (block 2,592,000) nobody can lift it, so no site may ask for it and the wallet has
// no screen that would sign it. And on/off values from a site are JSON true or false only.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { advancedRefusal } from "@common/siltAdvanced"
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
const DISPUTE = { pallet: "SubtensorModule", method: "dispute_coldkey_swap", args: {} }
const compose = (method: string, args: Record<string, unknown>) =>
  composeSiteCall(
    rt,
    { pallet: "SubtensorModule", method, args },
    core as unknown as RecipientCore,
    false
  )

test("fail-first DISPUTE-1: no site may ask for dispute_coldkey_swap", () => {
  expect(isDappCall(DISPUTE)).toBe(false)
  expect(dappCallNames()).not.toContain("SubtensorModule.dispute_coldkey_swap")
  expect(REVIEWED_SHAPES["SubtensorModule.dispute_coldkey_swap"]).toBeUndefined()
  const doc = readFileSync(join(here, "../../../../../../WALLET-DAPP-API.md"), "utf8")
  expect(doc).not.toMatch(/dispute_coldkey_swap/)
})

test("fail-first DISPUTE-1: the wallet has no screen for it, so it is never signed", () => {
  const call = rt.decodeCall(rt.composeCall("SubtensorModule", "dispute_coldkey_swap", {}))
  expect(describeCall(call as DecodedCall, { fromSite: true }).known).toBe(false)
  expect(describeCall(call as DecodedCall).known).toBe(false)
})

test("DISPUTE-1: not as a testnet developer call either", () => {
  expect(advancedRefusal(rt.registryJson(), DISPUTE)).toBeTruthy()
})

test("fail-first: a site's on/off value is true or false, never 1 or 0", () => {
  for (const method of ["set_reject_staking_hotkey_growth", "set_reject_locked_alpha"]) {
    for (const enabled of [1, 0, "1", "0"])
      expect(() => compose(method, { enabled }), `${method} ${enabled}`).toThrow(/true or false/)
    expect(() => compose(method, { enabled: "true" })).toThrow()
    for (const enabled of [true, false]) expect(() => compose(method, { enabled })).not.toThrow()
  }
})
