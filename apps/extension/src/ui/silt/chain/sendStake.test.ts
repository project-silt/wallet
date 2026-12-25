// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3: Send hands staked alpha over with transfer_stake. It stays on the same validator and
// subnet, only what is above a conviction lock is offered, and the review says it plainly.
import { expect, test } from "vitest"
import { DAPP_CALLS } from "../../../common/siltDapp"
import { transferStake } from "./calls"
import { type DecodedCall, describeCall } from "./describe"
import { nposRuntime } from "./fixtures/runtime"
import { parseAvailability, sendableStake } from "./sendStake"

const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const V = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"
const SN = 1_000_000_000n
const rt = nposRuntime()

test("transfer_stake: the same subnet both ways, the stake stays on its validator", () => {
  const call = transferStake(A, V, 1, 5n * SN)
  expect(call).toEqual({
    pallet: "SubtensorModule",
    name: "transfer_stake",
    params: {
      destination_coldkey: A,
      hotkey: V,
      origin_netuid: 1,
      destination_netuid: 1,
      alpha_amount: 5n * SN,
    },
  })
  const decoded = rt.decodeCall(rt.composeCall(call.pallet, call.name, call.params)) as DecodedCall
  expect(decoded.call_function).toBe("transfer_stake")
})

test('the review: "Send 5 SN1, staked behind X, to 5…"', () => {
  const call = transferStake(A, V, 1, 5n * SN)
  const decoded = rt.decodeCall(rt.composeCall(call.pallet, call.name, call.params)) as DecodedCall
  const d = describeCall(decoded, {
    symbol: () => "SN1",
    validators: { [V]: { text: "Alpha Validator", hasName: true } },
  } as never)
  expect(d.known).toBe(true)
  expect(d.title).toBe(`Send 5 SN1, staked behind Alpha Validator, to ${A}`)
  expect(d.lines.map(([k]) => k)).toEqual(["Send", "Validator", "To"])
  expect(d.spendSilt).toBe(0n)
})

test("a transfer between subnets is never described, so never signed", () => {
  const decoded = rt.decodeCall(
    rt.composeCall("SubtensorModule", "transfer_stake", {
      destination_coldkey: A,
      hotkey: V,
      origin_netuid: 1,
      destination_netuid: 2,
      alpha_amount: SN,
    })
  ) as DecodedCall
  expect(describeCall(decoded, {}).known).toBe(false)
})

test("sites can't ask for it: it isn't in the calls a site may send", () => {
  const all = JSON.stringify(DAPP_CALLS)
  expect(all).not.toMatch(/transfer_stake/)
})

test("availability: read as an object or as pairs; a subnet left out is nothing", () => {
  const row = { total: 10n * SN, locked: 4n * SN, available: 6n * SN }
  const want = { total: 10n * SN, locked: 4n * SN, available: 6n * SN }
  expect(parseAvailability({ [A]: { 1: row } }, A, 1)).toEqual(want)
  expect(parseAvailability([[A, [[1, row]]]], A, 1)).toEqual(want)
  // the chain leaves out a subnet with nothing locked
  expect(parseAvailability({ [A]: {} }, A, 1)).toEqual({ total: 0n, locked: 0n, available: null })
  expect(parseAvailability({}, A, 1)).toEqual({ total: 0n, locked: 0n, available: null })
})

test("only what is above the lock is offered, never more than the position", () => {
  const a = (available: bigint) => ({ total: 10n * SN, locked: 10n * SN - available, available })
  expect(sendableStake(5n * SN, a(10n * SN))).toEqual({ max: 5n * SN, locked: 0n })
  expect(sendableStake(5n * SN, a(3n * SN))).toEqual({ max: 3n * SN, locked: 2n * SN })
  expect(sendableStake(5n * SN, a(0n))).toEqual({ max: 0n, locked: 5n * SN })
  // no lock on record: all of it can go
  expect(sendableStake(5n * SN, { total: 0n, locked: 0n, available: null })).toEqual({
    max: 5n * SN,
    locked: 0n,
  })
})
