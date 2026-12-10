// SPDX-License-Identifier: GPL-3.0-or-later
// The wallet's staking and auto-buy calls encode for the Silt v2 runtime and read back as built.
import { expect, test } from "vitest"
import * as calls from "./calls"
import type { DecodedCall } from "./describe"
import { describeCall } from "./describe"
import { nposRuntime } from "./fixtures/runtime"

const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const rt = nposRuntime()

test("staking and auto-buy calls encode and describe", () => {
  const all = [
    calls.bond(5n, "Staked"),
    calls.bond(5n, { Account: A }),
    calls.bondExtra(5n),
    calls.unbond(5n),
    calls.withdrawUnbonded(),
    calls.nominate([A]),
    calls.chill(),
    calls.setPayee("Stash"),
    calls.payoutStakers(A, 3),
    calls.payoutStakers(A, 3, 1),
    calls.setAutoBuyPlan([[2, 50]]),
    calls.setAutoBuyPlan([]),
  ]
  for (const c of all) {
    const d = describeCall(rt.decodeCall(rt.composeCall(c.pallet, c.name, c.params)) as DecodedCall)
    expect(d.known, `${c.pallet}.${c.name}`).toBe(true)
  }
})

test("reward-bearing exposure after an instant unstake (pallet-staking reward_bearing)", async () => {
  const { rewardBearing } = await import("./staking")
  const G = 1_000_000_000n
  expect(rewardBearing(50n * G, null)).toBe(50n * G)
  // bonded 51.43, unstaked 10 → 41.43 of 51.43 still earns
  expect(rewardBearing(51_428_571_410n, [51_428_571_410n, 41_428_571_410n])).toBe(41428571385n)
  expect(rewardBearing(5n * G, [0n, 2n * G])).toBe(2n * G)
  expect(rewardBearing(5n * G, [10n * G, 0n])).toBe(0n)
})
