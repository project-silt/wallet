// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import {
  bookPrice,
  formatPrice,
  formatPriceValue,
  marketRateText,
  priceToFraction,
  rateText,
  showAmount,
  showExact,
} from "./units"

test("W7: a price picked in the order book reaches the order unchanged", () => {
  for (const p of [
    { n: 229647, d: 100000 },
    { n: 2606, d: 100000 },
    { n: 1, d: 3 },
    { n: 7, d: 1 },
    { n: 123456789, d: 1000000000 },
  ]) {
    const picked = priceToFraction(bookPrice(p))
    if (p.n === 1 && p.d === 3) continue // never ends: the four-decimal form, as before
    expect(BigInt(picked.n) * BigInt(p.d)).toBe(BigInt(p.n) * BigInt(picked.d))
  }
  expect(bookPrice({ n: 229647, d: 100000 })).toBe("2.29647")
  expect(bookPrice({ n: 1, d: 3 })).toBe("0.3333")
})

test("a market price read has 4 significant digits; entered and signed prices keep theirs", () => {
  expect(marketRateText("ORCA", { n: 229647, d: 100000 })).toBe("1 ORCA = 2.296 SILT")
  expect(marketRateText("SN8", { n: 2606, d: 100000 })).toBe("1 SN8 = 0.02606 SILT")
  expect(rateText("ORCA", { n: 229647, d: 100000 })).toBe("1 ORCA = 2.2965 SILT")
})

test("an amount has at most four decimals and is never shown as 0", () => {
  expect(showAmount(218_891_951n)).toBe("0.2188")
  expect(showAmount(500_000_000n)).toBe("0.5")
  expect(showAmount(1_234_567_890_000n)).toBe("1,234.5678")
  expect(showAmount(0n)).toBe("0")
  expect(showAmount(99_999n)).toBe("< 0.0001")
})

test("a limit on what leaves the account is rounded up", () => {
  expect(showAmount(218_891_951n, "up")).toBe("0.2189")
  expect(showAmount(218_800_000n, "up")).toBe("0.2188")
  expect(showAmount(1n, "up")).toBe("0.0001")
  expect(showAmount(0n, "up")).toBe("0")
})

test("every price has four decimals, or four digits below 1", () => {
  const price = (text: string, round?: "up" | "down") => formatPrice(priceToFraction(text), round)
  expect(price("2.191736")).toBe("2.1917")
  expect(price("2.27765")).toBe("2.2777")
  expect(price("2")).toBe("2")
  expect(price("0.5634567")).toBe("0.5635")
  expect(price("0.01234567")).toBe("0.01235")
  expect(price("0.00000123")).toBe("0.00000123")
  expect(price("2.19171", "up")).toBe("2.1918")
  expect(price("2.19179", "down")).toBe("2.1917")
  expect(price("2.1917", "up")).toBe("2.1917")
  expect(formatPrice(null)).toBe("–")
})

test("a market price has four digits that count", () => {
  expect(formatPriceValue(1716.2575)).toBe("1,716")
  expect(formatPriceValue(123456.7)).toBe("123,457")
  expect(formatPriceValue(19.5789)).toBe("19.58")
  expect(formatPriceValue(2.2072)).toBe("2.207")
  expect(formatPriceValue(2.1)).toBe("2.100")
  expect(formatPriceValue(0.56344)).toBe("0.5634")
  expect(formatPriceValue(0.000001234567)).toBe("0.0₅1235")
  expect(formatPriceValue(0)).toBe("0")
})

test("an amount that is signed as it is says when digits are left out", () => {
  expect(showExact(1_234_500_000n, "up")).toBe("1.2345")
  expect(showExact(1_234_567_890n, "up")).toBe("≈ 1.2346")
  expect(showExact(1_234_567_890n, "down")).toBe("≈ 1.2345")
  expect(showExact(123_456n, "up")).toBe("≈ 0.0001235")
  expect(showExact(1_234n, "up")).toBe("0.000001234")
  expect(showExact(1n, "up")).toBe("0.000000001")
  expect(showExact(18_446_744_073_709_551_615n, "down")).toBe("≈ 18,446,744,073.7095")
})
