// SPDX-License-Identifier: GPL-3.0-or-later
// SILT and alpha both use 9 decimals. Amounts on chain are integers ("grains").
export const DECIMALS = 9
const ONE = 10n ** BigInt(DECIMALS)

export const toBig = (value: unknown): bigint => {
  if (typeof value === "bigint") return value
  if (typeof value === "number") return BigInt(Math.trunc(value))
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value)
  if (value && typeof value === "object" && "toString" in value) return BigInt(String(value))
  return 0n
}

/** Format grains as a decimal string, trimming trailing zeros. */
export function formatAmount(grains: bigint, maxDecimals = 4): string {
  const negative = grains < 0n
  const abs = negative ? -grains : grains
  const whole = abs / ONE
  let frac = (abs % ONE).toString().padStart(DECIMALS, "0").slice(0, maxDecimals)
  frac = frac.replace(/0+$/, "")
  const wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${negative ? "-" : ""}${wholeText}${frac ? `.${frac}` : ""}`
}

/** Parse a user-entered decimal ("1.5") into grains. Throws on bad input. */
export function parseAmount(text: string): bigint {
  const clean = text.trim().replace(/,/g, "")
  if (!/^\d*(\.\d*)?$/.test(clean) || clean === "" || clean === ".")
    throw new Error("Enter an amount such as 1.5")
  const [whole, frac = ""] = clean.split(".")
  if (frac.length > DECIMALS) throw new Error(`Use at most ${DECIMALS} decimal places`)
  return BigInt(whole || "0") * ONE + BigInt(frac.padEnd(DECIMALS, "0") || "0")
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b))
const U32 = 0xffff_ffffn

/**
 * A price in SILT per alpha as the chain's exact fraction n/d (u32 each).
 * Both tokens have 9 decimals, so the grain ratio equals the whole-token ratio.
 */
export function priceToFraction(text: string): { n: number; d: number } {
  const clean = text.trim()
  if (!/^\d*(\.\d+)?$/.test(clean) || !/[1-9]/.test(clean))
    throw new Error("Enter a price above 0, such as 0.25")
  const [whole, frac = ""] = clean.split(".")
  let n = BigInt(whole || "0") * 10n ** BigInt(frac.length) + BigInt(frac || "0")
  let d = 10n ** BigInt(frac.length)
  const g = gcd(n, d)
  n /= g
  d /= g
  if (n > U32 || d > U32) throw new Error("That price has too many digits for the order book")
  return { n: Number(n), d: Number(d) }
}

export const fractionToNumber = (p: { n: number; d: number } | null | undefined) =>
  p?.d ? p.n / p.d : 0

export const formatPrice = (p: { n: number; d: number } | null | undefined) => {
  if (!p) return "–"
  const v = fractionToNumber(p)
  return v >= 1 ? v.toFixed(4).replace(/\.?0+$/, "") : v.toPrecision(4).replace(/\.?0+$/, "")
}
