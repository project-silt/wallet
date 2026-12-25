// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import {
  circulatingSupply,
  dailyYield,
  formatDailyYield,
  isHighYield,
  issuedPerDay,
  marketCap,
  subnetPageUrl,
  validatorYields,
} from "./subnetFigures"

const G = 10n ** 9n

describe("a subnet's figures, as siltapp works them out", () => {
  test("tokens in circulation: issued less burned, never below zero", () => {
    expect(circulatingSupply(1_000n * G, 150n * G)).toBe(850n * G)
    expect(circulatingSupply(1_000n * G, 0n)).toBe(1_000n * G)
    expect(circulatingSupply(10n, 20n)).toBe(0n)
  })

  test("market cap: tokens in circulation at the last price, rounded down like siltFor", () => {
    // 850 tokens at 1/3 SILT
    expect(marketCap(850n * G, { n: 1, d: 3 })).toBe(283_333_333_333n)
    expect(marketCap(850n * G, { n: 5, d: 2 })).toBe(2_125n * G)
    expect(marketCap(850n * G, null)).toBeNull()
    expect(marketCap(850n * G, { n: 1, d: 0 })).toBeNull()
  })

  test("its page on the network's explorer", () => {
    expect(subnetPageUrl("https://siltapp.io", 7)).toBe("https://siltapp.io/#subnets/7")
    expect(subnetPageUrl("https://testnet.siltapp.io/", 12)).toBe(
      "https://testnet.siltapp.io/#subnets/12"
    )
  })

  test("issued per day: a block every 3 seconds", () => {
    // testnet: 0.25 a block
    expect(issuedPerDay(250_000_000n)).toBe(7_200n * G)
  })
})

describe("a subnet validator's daily yield", () => {
  test("the last payout over the stake before it, times the payouts in a day", () => {
    // 295.2 paid on 125,000 staked, a payout every 1,440 blocks: 20 a day
    const rate = dailyYield(
      { dividends: 295_200_000_000n, stakeAfter: 125_295_200_000_000n, stakeNow: 1n },
      1440
    )
    expect(rate).toBeCloseTo((295.2 / 125_000) * 20, 12)
  })

  test("without the stake after the payout, the stake now", () => {
    expect(dailyYield({ dividends: 10n * G, stakeAfter: null, stakeNow: 1_000n * G }, 360)).toBe(
      0.8
    )
  })

  test("nothing paid, nothing staked or no payouts: no figure", () => {
    expect(dailyYield({ dividends: 0n, stakeAfter: 10n, stakeNow: 10n }, 360)).toBeUndefined()
    expect(dailyYield({ dividends: 5n, stakeAfter: 5n, stakeNow: 0n }, 360)).toBeUndefined()
    expect(dailyYield({ dividends: 5n, stakeAfter: null, stakeNow: 100n }, 0)).toBeUndefined()
  })

  test("written as siltapp: about so much a day, 2 decimals", () => {
    expect([0.4724, 0.0123, 0.00004, 0.5].map(formatDailyYield)).toEqual([
      "≈ 47.24% a day",
      "≈ 1.23% a day",
      "≈ 0.004% a day",
      "≈ 50.00% a day",
    ])
  })

  test("read from the chain: only validators the last payout paid", async () => {
    const reads: string[] = []
    const client = {
      storageMap: async (_p: string, item: string, prefix: unknown[]) => {
        reads.push(`${item}:${prefix.join()}`)
        return [
          [["paid"], 10n * G],
          [["unpaid"], 0n],
        ]
      },
      storageOrDefault: async () => 1440,
      storage: async (_p: string, item: string, [hotkey]: [string]) => {
        reads.push(`${item}:${hotkey}`)
        return item === "TotalHotkeyAlphaLastEpoch" ? 1_010n * G : 1_200n * G
      },
    } as unknown as SiltClient
    expect(await validatorYields(client, 2)).toEqual({ paid: (10 / 1_000) * 20 })
    expect(reads).toEqual([
      "AlphaDividendsPerSubnet:2",
      "TotalHotkeyAlphaLastEpoch:paid",
      "TotalHotkeyAlpha:paid",
    ])
  })
})

test("a yield above 1% a day gets the note, uncapped (Lee, Dec 15)", () => {
  expect(isHighYield(0.01)).toBe(false)
  expect(isHighYield(0.0101)).toBe(true)
  expect(isHighYield(0.4724)).toBe(true)
})
