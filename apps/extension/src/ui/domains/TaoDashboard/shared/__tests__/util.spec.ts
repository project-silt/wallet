import { describe, expect, it } from "vitest"
import { formatCompactNumber, raoToTao } from "../util"

// ─── raoToTao ───────────────────────────────────────────────────────────────

describe("raoToTao", () => {
  it("converts zero rao to 0 TAO", () => {
    expect(raoToTao("0")).toBe(0)
    expect(raoToTao(0n)).toBe(0)
  })

  it("converts exactly 1 TAO (1e9 rao)", () => {
    expect(raoToTao("1000000000")).toBe(1)
    expect(raoToTao(1_000_000_000n)).toBe(1)
  })

  it("converts fractional amounts correctly", () => {
    // 500_000_000 rao = 0.5 TAO
    expect(raoToTao("500000000")).toBeCloseTo(0.5)
    // 1 rao = 1e-9 TAO
    expect(raoToTao("1")).toBeCloseTo(1e-9)
  })

  it("handles large amounts beyond Number.MAX_SAFE_INTEGER rao", () => {
    // 10 billion TAO in rao = 10_000_000_000 * 1e9 = 1e19
    const largeRao = "10000000000000000000"
    expect(raoToTao(largeRao)).toBeCloseTo(10_000_000_000)
  })

  it("handles negative amounts", () => {
    expect(raoToTao("-1000000000")).toBe(-1)
    expect(raoToTao(-1_000_000_000n)).toBe(-1)
    expect(raoToTao("-500000000")).toBeCloseTo(-0.5)
  })

  it("returns 0 for null and undefined", () => {
    expect(raoToTao(null)).toBe(0)
    expect(raoToTao(undefined)).toBe(0)
  })

  it("falls back to Number parsing for non-BigInt strings", () => {
    // "1.5" can't be parsed as BigInt, but Number("1.5") / 1e9 works
    expect(raoToTao("1.5")).toBeCloseTo(1.5 / 1e9)
  })

  it("returns 0 for completely invalid strings", () => {
    expect(raoToTao("not-a-number")).toBe(0)
  })
})

// ─── formatCompactNumber ────────────────────────────────────────────────────

describe("formatCompactNumber", () => {
  it("returns '0' for zero", () => {
    expect(formatCompactNumber(0)).toBe("0")
  })

  it("has siltapp's units, from 10,000 on", () => {
    expect(
      [999, 2391.416, 12_345.6, 25_640_000, 1_200_000_000].map((n) => formatCompactNumber(n))
    ).toEqual(["999", "2,391", "12.35k", "25.64M", "1.2B"])
  })
})
