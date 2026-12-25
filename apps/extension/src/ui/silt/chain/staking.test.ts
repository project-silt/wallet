// SPDX-License-Identifier: GPL-3.0-or-later
// The wallet's staking calls encode for the Silt v2 runtime and read back as built.
import { describe, expect, test } from "vitest"
import * as calls from "./calls"
import type { DecodedCall } from "./describe"
import { describeCall } from "./describe"
import { nposRuntime } from "./fixtures/runtime"
import { cleanName, formatRate, yearlyRate, yearlyRates } from "./staking"

const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const rt = nposRuntime()

test("staking calls encode and describe", () => {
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

describe("what the staking screen shows", () => {
  test("the yearly return is siltapp's: daily reward over a year, less commission, over all stake", () => {
    const G = 10n ** 9n
    // 7,200 SILT a day on 1,000,000 staked
    expect(yearlyRate(1_000_000n * G)).toBeCloseTo(2.628, 6)
    expect(yearlyRate(1_000_000n * G, 0.1)).toBeCloseTo(2.3652, 6)
    expect(yearlyRate(0n)).toBeUndefined()
    expect([0.071, 0.2628, 42.8].map(formatRate)).toEqual(["7.10%", "26.28%", "4,280.00%"])
  })

  test("a waiting validator shows no yearly return", async () => {
    const G = 10n ** 9n
    const client = {
      storageMap: async () => [
        ["busy", { commission: 100_000_000 }],
        ["waiting", { commission: 0 }],
      ],
      storage: async (_p: string, _i: string, [, v]: [number, string]) =>
        v === "busy" ? { total: 1_000_000n * G } : null,
    }
    const rates = await yearlyRates(client as never, 3)
    expect(Object.keys(rates)).toEqual(["busy"])
    expect(rates.busy).toBeCloseTo(2.3652, 6)
  })

  test("on-chain names can't hide or reverse text", () => {
    expect(cleanName("  Silt ‮esrever\u0000  One ")).toBe("Silt esrever One")
    expect(cleanName("​")).toBeUndefined()
    expect(cleanName("x".repeat(99))).toHaveLength(32)
  })
})
