import { expect, test } from "vitest"
import { formatBalance, formatFee } from "./formatBalance"

test("one way to write a balance: two fixed decimals, never rounded up (as siltapp)", () => {
  expect(formatBalance(1.7)).toBe("1.70")
  expect(formatBalance("2.75349999")).toBe("2.75")
  expect(formatBalance(1.7 + 0.2107977 + 0.0025482)).toBe("1.91")
  expect(formatBalance(0.1 + 0.2)).toBe("0.30")
  expect(formatBalance("12345.678")).toBe("12,345.67")
  expect(formatBalance("1234567")).toBe("1,234,567.00")
  expect(formatBalance("2500000000")).toBe("2.50B")
  expect(formatBalance(0)).toBe("0.00")
  expect(formatBalance(0.00005)).toBe("0.00005") // never 0.00 for a non-zero amount (Lee)
  expect(formatBalance("245.84119", 4)).toBe("245.8411")
})

test("a fee is one number with four decimals, rounded up", () => {
  expect(formatFee(386_272n)).toBe("0.0004")
  expect(formatFee("780805")).toBe("0.0008")
  expect(formatFee(1_000_780_805n)).toBe("1.0008")
  expect(formatFee(1_000_000_000n)).toBe("1.0000")
  expect(formatFee(0n)).toBe("0.0000")
})
