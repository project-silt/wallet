// SPDX-License-Identifier: GPL-3.0-or-later
// One-signature staking: the wallet signs three batch shapes and refuses every other one.

import { describe, expect, test } from "vitest"
import { DAPP_CALLS, isDappCall } from "../../../common/siltDapp"
import { bond, bondAndNominate, chill, nominate, payoutMany, stopAndUnbond, unbond } from "./calls"
import { type DecodedCall, describeCall, MAX_PAYOUTS } from "./describe"
import { nposRuntime } from "./fixtures/runtime"
import { destinationsOf } from "./recipients"
import type { SiltCall } from "./tx"

const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const BOB = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"
const SILT = 1_000_000_000n

describe.each(["npos", "testnet-502"] as const)("batches on %s", (which) => {
  const rt = nposRuntime(which)
  const compose = (c: SiltCall) => rt.composeCall(c.pallet, c.name, c.params)
  const decode = (c: SiltCall) => rt.decodeCall(compose(c)) as DecodedCall
  const wrap = (name: string, ...calls: SiltCall[]): SiltCall => ({
    pallet: "Utility",
    name,
    params: { calls: calls.map(compose) },
  })
  const send: SiltCall = {
    pallet: "Balances",
    name: "transfer_keep_alive",
    params: { dest: BOB, value: SILT },
  }

  test("stake: bond, then nominate", () => {
    const d = describeCall(decode(bondAndNominate(rt, 25n * SILT, "Staked", [ALICE, BOB])))
    expect(d.known).toBe(true)
    expect(d.title).toBe("Stake 25 SILT, then stake behind 2 validators")
    expect(d.spendSilt).toBe(25n * SILT)
    expect(d.lines).toEqual([
      ["Step 1", "Stake 25 SILT"],
      ["Stake", "25 SILT"],
      ["Rewards go to", "your stake"],
      ["Step 2", "Stake behind 2 validators"],
      ["Validators", ALICE],
      ["", BOB],
    ])
  })

  test("a payee inside the batch is shown and checked as a recipient", () => {
    const call = decode(bondAndNominate(rt, SILT, { Account: BOB }, [ALICE]))
    expect(describeCall(call).lines).toContainEqual(["Rewards go to", BOB])
    expect(destinationsOf(call)).toEqual([BOB])
  })

  test("unstake everything: chill, then unbond", () => {
    const d = describeCall(decode(stopAndUnbond(rt, 3n * SILT)))
    expect(d.known).toBe(true)
    expect(d.title).toBe("Stop staking behind validators (or validating), then unstake 3 SILT")
    expect(d.spendSilt).toBe(0n)
  })

  test("payouts: 2 at most (WB-4), each one listed", () => {
    const rewards = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ validator: ALICE, era: i + 1, page: i % 2 }))
    expect(payoutMany(rt, rewards(1)).pallet).toBe("Staking")
    expect(MAX_PAYOUTS).toBe(2)
    const d = describeCall(decode(payoutMany(rt, rewards(MAX_PAYOUTS))))
    expect(d.known).toBe(true)
    expect(d.title).toBe("Pay out 2 staking rewards")
    expect(d.lines.filter(([k]) => k === "Daily reward round").map(([, v]) => v)).toEqual(
      rewards(MAX_PAYOUTS).map((r) => String(r.era))
    )
    expect(describeCall(decode(payoutMany(rt, rewards(MAX_PAYOUTS + 1)))).known).toBe(false)
  })

  test.each([
    ["a transfer added", wrap("batch_all", bond(SILT, "Staked"), nominate([ALICE]), send)],
    ["a transfer in place of a step", wrap("batch_all", bond(SILT, "Staked"), send)],
    ["only transfers", wrap("batch_all", send, send)],
    ["the wrong order", wrap("batch_all", nominate([ALICE]), bond(SILT, "Staked"))],
    ["one step", wrap("batch_all", bond(SILT, "Staked"))],
    ["no steps", wrap("batch_all")],
    ["a batch in a batch", wrap("batch_all", wrap("batch_all", chill(), unbond(SILT)))],
    ["batch, which keeps going after a failure", wrap("batch", chill(), unbond(SILT))],
    ["force_batch", wrap("force_batch", chill(), unbond(SILT))],
  ])("refused: %s", (_name, call) => {
    expect(describeCall(decode(call)).known).toBe(false)
  })
})

test("sites can't ask for a batch", () => {
  expect(Object.keys(DAPP_CALLS)).not.toContain("Utility")
  expect(isDappCall({ pallet: "Utility", method: "batch_all", args: { calls: [] } })).toBe(false)
})
