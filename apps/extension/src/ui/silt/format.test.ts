import { describe, expect, it } from "vitest"

import {
  amount,
  amount4,
  amountNumber,
  axisNumber,
  compact,
  compactNumber,
  daily,
  int,
  percent,
  price,
  priceColumn,
  priceNumber,
} from "./format"

const T = 1_000_000_000n

describe("one number format, as siltapp (SILT-NUMBER-FORMAT.md)", () => {
  it("aggregates: written out below 10,000, K/M/B/T with 2 decimals from there", () => {
    expect(compact(9_770n * T)).toBe("9,770.00")
    expect(compact(950n * T)).toBe("950.00")
    expect(compact(2_117_800_000_000n)).toBe("2,117.80")
    expect(compact(10_000n * T)).toBe("10.00K")
    expect(compact(32_926n * T)).toBe("32.93K")
    expect(compact(1_234_567n * T)).toBe("1.23M")
    expect(compact(16_640_000n * T)).toBe("16.64M")
    expect(compact(1_200_000_000n * T)).toBe("1.20B")
    expect(compact(1_200_000_000_000n * T)).toBe("1.20T")
    expect(compact(0n)).toBe("0.00")
    expect(compact(undefined)).toBe("—")
    expect(compactNumber(7_200)).toBe("7,200.00")
  })

  it("balances: in full with fixed decimals, cut off, never rounded up", () => {
    expect(amount(7_200n * T)).toBe("7,200.00")
    expect(amount(1_234_567n * T)).toBe("1,234,567.00")
    expect(amount(1_999_999_999n)).toBe("1.99")
    expect(amount(245_841_199_999n, 4)).toBe("245.8411")
    // a non-zero amount never reads 0.00 (Lee): decimals up to its first digit, cut off
    expect(amount(1n)).toBe("0.000000001")
    expect(amount(4_900_000n)).toBe("0.004")
    expect(amount(12_300n)).toBe("0.00001")
    expect(amount(-4_900_000n)).toBe("−0.004")
    expect(amount(10_000_000n)).toBe("0.01")
    expect(amount(1_004_000_000n)).toBe("1.00")
    // W7: never rounded up, even when the first digit is kept
    expect(amount(9_990_000n)).toBe("0.009")
    expect(amount(4_999_999n)).toBe("0.004")
    expect(compact(4_900_000n)).toBe("0.004")
    expect(amount(0n, 4)).toBe("0.0000")
    expect(amount(-1_500_000_000n)).toBe("−1.50")
    expect(amount(1_500_000_000n * T)).toBe("1.50B")
    // shortened amounts are cut off too, never rounded up (W7, F-2)
    expect(amount(1_999_999_999_999_000_000n)).toBe("1.99B")
    expect(amount(-1_999_999_999_999_000_000n)).toBe("−1.99B")
    expect(amount(2_345_678_000_000n * T)).toBe("2.34T")
    expect(amount(null)).toBe("—")
    expect(amount(123_456n, 2, 3)).toBe("123.45")
  })

  it("order amounts: half up at 4 decimals", () => {
    expect(amount4(1_234_550_000n)).toBe("1.2346")
    expect(amount4(1_234_549_999n)).toBe("1.2345")
  })

  it("prices: 4 significant digits, tiny ones with the subscript", () => {
    expect(
      [2.2777, 0.58322, 1143.88, 0.025443].map((v) => price({ n: Math.round(v * 1e6), d: 1e6 }))
    ).toEqual(["2.278", "0.5832", "1,144", "0.02544"])
    expect(priceNumber(0.00000001234)).toBe("0.0₇1234")
    // a carry in the rounding keeps the value (W7, F-1): 0.000099999 ≈ 0.0001000
    expect(priceNumber(0.000099999)).toBe("0.0₃1000")
    expect(priceNumber(0.0000099996)).toBe("0.0₄1000")
    expect(priceNumber(0)).toBe("0")
    expect(price(null)).toBe("—")
  })

  it("a price column has the same decimals in every row", () => {
    const fmt = priceColumn([1 / 20, 1 / 102, null])
    expect([fmt(1 / 20), fmt(1 / 102), fmt(null)]).toEqual(["0.050000", "0.009804", "—"])
    expect(priceColumn([2.5, 1.25])(2.5)).toBe("2.500")
  })

  it("percentages, yields, counts and axes", () => {
    expect(percent(0.0335)).toBe("3.35%")
    expect(percent(0.05)).toBe("5.00%")
    expect(percent(0)).toBe("0.00%")
    expect(percent(0.0067, true)).toBe("+0.67%")
    expect(percent(-0.0067, true)).toBe("−0.67%")
    expect(percent(undefined)).toBe("—")
    expect(daily(0.0007)).toBe("≈ 0.07% a day")
    // tiny yields keep their first digit (Lee)
    expect(daily(0.00004)).toBe("≈ 0.004% a day")
    expect(daily(0)).toBe("≈ 0.00% a day")
    expect(percent(0.0000049)).toBe("0.0004%")
    expect(int(1_301_910)).toBe("1,301,910")
    expect(int(28_800n)).toBe("28,800")
    expect(axisNumber(1234)).toBe("1,234")
    expect(axisNumber(12_300)).toBe("12.30K")
  })

  it("token numbers given as text or numbers", () => {
    expect(amountNumber("1234.5678", 2)).toBe("1,234.56")
    expect(amountNumber(0.4, 2)).toBe("0.40")
    expect(amountNumber("", 2)).toBe("—")
  })
})
