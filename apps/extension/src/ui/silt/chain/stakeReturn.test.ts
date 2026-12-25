// SPDX-License-Identifier: GPL-3.0-or-later
// The daily return written as siltapp writes it. The vectors are in a JSON file so that a shared
// one from siltapp can take its place (STAKE_RETURN_VECTORS=<path> to run against another copy).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, test } from "vitest"
import {
  AFTER_COMMISSION,
  amountReturn,
  averageCommission,
  chosenCommission,
  combined,
  formatDaily,
  formatDailyPct,
  formatPerDay,
  formatStaked,
  heldReturn,
  holdingLine,
  isHighDaily,
  type NetworkValidator,
  perDayLine,
  RETURN_TIP,
  REWARDS_CHOICE_NOTE,
  rewardPerDay,
  rewardsChangeNote,
  siltappAmount,
  stakeNetwork,
  totalStaked,
  yearlyRate,
} from "./stakeReturn"

const G = 10n ** 9n
const silt = (s: string) => {
  const [w, f = ""] = s.split(".")
  return BigInt(w) * G + BigInt(f.padEnd(9, "0"))
}

type Vectors = {
  network: {
    rewardPerDay: string
    totalStaked: string
    commission: number
    shown: string
    high: boolean
  }[]
  amount: {
    rewardPerDay: string
    totalStaked: string
    amount: string
    commission: number
    perDay: string
    daily: string
  }[]
}
const file =
  process.env.STAKE_RETURN_VECTORS ??
  join(dirname(fileURLToPath(import.meta.url)), "fixtures/stake-return-vectors.json")
const vectors = JSON.parse(readFileSync(file, "utf8")) as Vectors

describe("the network's return now, as siltapp", () => {
  test.each(vectors.network)("$totalStaked staked, commission $commission: $shown", (v) => {
    const yearly = yearlyRate(silt(v.rewardPerDay), silt(v.totalStaked), v.commission)
    expect(formatDaily(yearly)).toBe(v.shown)
    expect(isHighDaily(yearly)).toBe(v.high)
  })
})

describe("what an amount would earn a day", () => {
  test.each(vectors.amount)("$amount SILT: $perDay", (v) => {
    const r = amountReturn(silt(v.rewardPerDay), silt(v.totalStaked), silt(v.amount), v.commission)
    expect(r).not.toBeNull()
    expect(perDayLine(r!.perDay)).toBe(v.perDay)
    expect(formatDaily(r!.yearly)).toBe(v.daily)
    expect(formatDailyPct(r!.pct)).toBe(v.daily)
  })
  test("no amount, or no reward: nothing", () => {
    expect(amountReturn(silt("7200"), silt("1000"), 0n, 0)).toBeNull()
    expect(amountReturn(0n, silt("1000"), silt("1"), 0)).toBeNull()
  })
  test("the second line", () => {
    expect(AFTER_COMMISSION).toBe(", after validator commission · falls as more SILT is staked")
  })
})

describe("the reward a day", () => {
  test("0.25 SILT a block, a block every 3 seconds: 7,200 SILT", () => {
    expect(rewardPerDay()).toBe(silt("7200"))
    expect(rewardPerDay(3000)).toBe(silt("7200"))
    expect(rewardPerDay(6000)).toBe(silt("3600"))
  })
  test("nothing staked: no rate", () => {
    expect(yearlyRate(silt("7200"), 0n)).toBeNull()
    expect(formatDaily(null)).toBe("—")
  })
})

describe("commission", () => {
  const vs: NetworkValidator[] = [
    { stash: "a", commission: 0.1, active: true, backing: silt("300") },
    { stash: "b", commission: 0.0, active: true, backing: silt("100") },
    { stash: "c", commission: 0.5, active: false, backing: 0n },
    { stash: "d", commission: 0.9, active: true, backing: 0n },
  ]
  test("the network's: weighted by stake, elected validators with stake only", () => {
    expect(averageCommission(vs)).toBeCloseTo(0.075, 12)
    expect(totalStaked(vs)).toBe(silt("400"))
  })
  test("the chosen ones': a plain mean", () => {
    expect(chosenCommission(vs, ["a", "b"])).toBeCloseTo(0.05, 12)
    expect(chosenCommission(vs, ["c"])).toBe(0.5)
  })
  test("none chosen or none known: the network's", () => {
    expect(chosenCommission(vs, [])).toBeCloseTo(0.075, 12)
    expect(chosenCommission(vs, ["zz"])).toBeCloseTo(0.075, 12)
  })
  test("nothing staked: 0", () => {
    expect(averageCommission([])).toBe(0)
  })
})

describe("SILT already staked", () => {
  test("its share of the pool it is in", () => {
    // 1,000 of 100,000 at 5%: 7,200 × 1% × 95% = 68.40 a day, 6.84% a day
    const r = heldReturn(silt("7200"), silt("100000"), silt("1000"), 0.05)!
    expect(formatPerDay(r.perDay)).toBe("68.40")
    expect(formatDailyPct(r.pct)).toBe("≈ 6.84% a day")
  })
  test("staked since the round began: it is the pool", () => {
    const r = heldReturn(silt("7200"), 0n, silt("10"), 0)!
    expect(formatPerDay(r.perDay)).toBe("7,200.00")
  })
  test("several holdings: weighted by size", () => {
    const c = combined([
      { amount: silt("100"), perDay: Number(silt("1")) },
      { amount: silt("300"), perDay: 0 },
    ])!
    expect(c.pct).toBeCloseTo(0.0025, 12)
    expect(holdingLine(c, "SN8")).toBe("≈ 0.25% a day · ≈ 1.00 SN8 a day")
    expect(combined([])).toBeNull()
  })
})

describe("amounts, as siltapp's amount()", () => {
  test("a day: 4 decimals under 1, 2 from 1 on, cut off", () => {
    expect(formatPerDay(silt("0.12345"))).toBe("0.1234")
    expect(formatPerDay(silt("0.12"))).toBe("0.12")
    expect(formatPerDay(silt("1"))).toBe("1.00")
    expect(formatPerDay(silt("1234.5678"))).toBe("1,234.56")
    expect(formatPerDay(648_000n)).toBe("0.0006")
  })
  test("a tiny amount never reads 0.00", () => {
    expect(formatPerDay(4_900n)).toBe("0.000004")
    expect(siltappAmount(0n, 4)).toBe("0.0000")
  })
  test("a billion and more: shortened, cut off", () => {
    expect(siltappAmount(silt("1999999999.999"), 2)).toBe("1.99B")
    expect(siltappAmount(silt("2500000000000"), 2)).toBe("2.50T")
  })
  test("staked, in the rewards line: 4 decimals, grouped", () => {
    expect(formatStaked(silt("1234567.891234567"))).toBe("1,234,567.8912")
    expect(formatStaked(silt("5"))).toBe("5.0000")
  })
})

describe("words, as siltapp", () => {
  test("Rewards go to", () => {
    expect(REWARDS_CHOICE_NOTE).toBe(
      "This choice covers all the SILT this account stakes. To do both, stake from two accounts and pick one choice on each."
    )
    expect(rewardsChangeNote(silt("12.5"))).toBe(
      "This changes where rewards go for all 12.5000 SILT staked from this account."
    )
  })
  test("no yearly figure in the tip", () => {
    expect(RETURN_TIP).not.toMatch(/a year|APR/)
  })
})

describe("reading the network", () => {
  const prefs = (c: number) => ({ commission: BigInt(Math.round(c * 1e9)) })
  const client = {
    storage: async (_pallet: string, item: string, params: unknown[] = []) => {
      if (item === "ActiveEra") return { index: 5 }
      if (item === "ErasStakersOverview") {
        const [era, stash] = params as [number, string]
        if (era !== 5) return null
        return stash === "a"
          ? { total: silt("300") }
          : stash === "b"
            ? { total: silt("100") }
            : null
      }
      return null
    },
    storageMap: async () => [
      ["a", prefs(0.1)],
      ["b", prefs(0)],
      ["c", prefs(0.5)],
    ],
    runtime: async () => ({
      constant: (p: string, n: string) => (p === "Timestamp" && n === "MinimumPeriod" ? 1500n : 0n),
    }),
  }
  test("elected by exposure, backed by its total, a block every 2 × MinimumPeriod", async () => {
    const n = await stakeNetwork(client as never)
    expect(n.rewardPerDay).toBe(silt("7200"))
    expect(n.totalStaked).toBe(silt("400"))
    expect(n.averageCommission).toBeCloseTo(0.075, 12)
    expect(n.validators.find((v) => v.stash === "c")).toMatchObject({ active: false, backing: 0n })
  })
})
