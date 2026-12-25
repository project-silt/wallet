// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import { formatDailyPct, formatPerDay, holdingLine, type StakeNetwork } from "./chain/stakeReturn"
import { heldStakes, holdingReturns, siltHeldReturn } from "./holdingReturns"

const G = 10n ** 9n
const reserve = (label: string, planck: bigint) => ({ label, amount: { planck } })

describe("the staked holdings among the balances", () => {
  test("SILT and alpha staked; free, orders and empty ones left out", () => {
    const held = heldStakes([
      {
        id: "a1",
        address: "5A",
        tokenId: "mainnet:substrate-native",
        reserves: [reserve("staked", 10n * G), reserve("orders", G)],
      },
      { id: "a2", address: "5A", tokenId: "mainnet:substrate-dtao:8", reserves: [] },
      {
        id: "a3",
        address: "5A",
        tokenId: "mainnet:substrate-dtao:8:5HOT",
        reserves: [reserve("staked", 4n * G)],
      },
      {
        id: "a4",
        address: "5B",
        tokenId: "mainnet:substrate-dtao:8:5OTHER",
        reserves: [reserve("staked", 0n)],
      },
    ])
    expect(held).toEqual([
      { key: "a1", address: "5A", amount: 10n * G },
      { key: "a3", address: "5A", amount: 4n * G, netuid: 8, hotkey: "5HOT" },
    ])
  })
})

describe("SILT an account stakes", () => {
  const network: StakeNetwork = {
    rewardPerDay: 7200n * G,
    totalStaked: 100_000n * G,
    averageCommission: 0.05,
    validators: [
      { stash: "v1", commission: 0.05, active: true, backing: 60_000n * G },
      { stash: "v2", commission: 0.15, active: true, backing: 40_000n * G },
      { stash: "w", commission: 0, active: false, backing: 0n },
    ],
  }
  test("its share of the daily reward, after its validators' commission (a plain mean)", () => {
    const r = siltHeldReturn(network, 1000n * G, ["v1", "v2"])!
    // 7,200 × 1% × (1 − 10%) = 64.80
    expect(formatPerDay(r.perDay)).toBe("64.80")
    expect(formatDailyPct(r.pct)).toBe("≈ 6.48% a day")
  })
  test("a waiting validator among them doesn't count", () => {
    const r = siltHeldReturn(network, 1000n * G, ["v1", "w"])!
    expect(formatPerDay(r.perDay)).toBe("68.40")
  })
  test("behind waiting validators only: nothing until one is elected", () => {
    expect(siltHeldReturn(network, 1000n * G, ["w"])).toEqual({ perDay: 0n, pct: 0, yearly: 0 })
  })
  test("no validators named: the network's average commission", () => {
    expect(formatPerDay(siltHeldReturn(network, 1000n * G, [])!.perDay)).toBe("68.40")
  })
})

describe("each holding, and all of them", () => {
  const held = [
    { key: "s", address: "5A", amount: 10n * G },
    { key: "x", address: "5A", amount: 100n * G, netuid: 8, hotkey: "5HOT" },
    { key: "y", address: "5B", amount: 300n * G, netuid: 8, hotkey: "5COLD" },
  ]
  test("unknown until read", () => {
    expect(holdingReturns(held, undefined)).toBeUndefined()
  })
  test("alpha: the validator's daily yield; one its subnet's last payout skipped earns 0", () => {
    const r = holdingReturns(held, {
      silt: { "5A": { active: (10n * G).toString(), perDay: Number(G) / 10 } },
      yields: { 8: { "5HOT": 0.01 } },
    })!
    expect(holdingLine(r.byKey.get("x")!, "SN8")).toBe("≈ 1.00% a day · ≈ 1.00 SN8 a day")
    expect(holdingLine(r.byKey.get("y")!, "SN8")).toBe("≈ 0.00% a day · ≈ 0.00 SN8 a day")
    expect(holdingLine(r.byKey.get("s")!, "SILT")).toBe("≈ 1.00% a day · ≈ 0.10 SILT a day")
  })
  test("the subnet's total: weighted by stake", () => {
    const alpha = held.filter((h) => h.netuid === 8)
    const r = holdingReturns(alpha, { silt: {}, yields: { 8: { "5HOT": 0.01 } } })!
    // 1 SN8 a day on 400: 0.25%
    expect(holdingLine(r.total!, "SN8")).toBe("≈ 0.25% a day · ≈ 1.00 SN8 a day")
  })
  test("a subnet not read: nothing shown for it", () => {
    const r = holdingReturns(held, { silt: {}, yields: {} })!
    expect(r.byKey.size).toBe(0)
    expect(r.total).toBeNull()
  })
})
