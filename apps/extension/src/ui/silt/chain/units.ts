// SPDX-License-Identifier: GPL-3.0-or-later
// SILT and alpha both use 9 decimals. Amounts on chain are integers ("grains").
import { amountTextProblem } from "../amountText"
import { priceNumber } from "../format"

export const DECIMALS = 9
const ONE = 10n ** BigInt(DECIMALS)

/**
 * A whole number the chain gave. Throws on anything else: a value that can't be read must never
 * pass for 0. Where an empty storage key does mean 0, the caller says so.
 */
export const toBig = (value: unknown): bigint => {
  if (typeof value === "bigint") return value
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value)
  const text =
    typeof value === "string" || (value && typeof value === "object") ? String(value) : ""
  if (/^-?\d+$/.test(text)) return BigInt(text)
  throw new Error("The wallet can't read a number from the chain")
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

/** The most decimals of an amount that anyone reads (Lee, 4.3.2). The exact one is a click away. */
const SHOWN = 4
const STEP = 10n ** BigInt(DECIMALS - SHOWN)

/**
 * An amount as the wallet shows it: at most four decimals. What you get, hold or send is cut, never
 * rounded up. "up" is for a limit on what can leave the account ("max", "up to", "at most"), which
 * may never say less than it is.
 */
export function showAmount(grains: bigint, round: "down" | "up" = "down"): string {
  if (grains > 0n && round === "up")
    return formatAmount(((grains + STEP - 1n) / STEP) * STEP, SHOWN)
  if (grains > 0n && grains < STEP) return `< ${formatAmount(STEP, SHOWN)}`
  return formatAmount(grains, SHOWN)
}

/**
 * An amount that is signed as it is. Where the wallet leaves digits out it says so ("≈ 1.2346"):
 * rounded up when it leaves the account, four digits below 1, so it never reads as nothing (W7).
 */
export function showExact(grains: bigint, round: "up" | "down"): string {
  const shown = formatFraction(grains, ONE, round)
  return shown === formatAmount(grains, DECIMALS) ? shown : `≈ ${shown}`
}

/** Parse a user-entered decimal ("1.5") into grains. Throws on bad input. */
export function parseAmount(text: string): bigint {
  // as typed: a comma or a space is refused, never removed (BH-2; "0,5" was read as 5)
  const problem = amountTextProblem(text, DECIMALS)
  if (problem) throw new Error(problem.message.replace("{{decimals}}", String(DECIMALS)))
  if (!/\d/.test(text)) throw new Error("Enter an amount such as 1.5")
  const [whole, frac = ""] = text.split(".")
  return BigInt(whole || "0") * ONE + BigInt(frac.padEnd(DECIMALS, "0") || "0")
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b))
const U32 = 0xffff_ffffn

/**
 * A price in SILT per alpha as the chain's exact fraction n/d (u32 each).
 * Both tokens have 9 decimals, so the grain ratio equals the whole-token ratio.
 */
export function priceToFraction(text: string): { n: number; d: number } {
  // as typed, like every amount (BH-2)
  const clean = text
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

/** What a subnet's token is counted in when its owner gave it no ticker, as in Siltapp. */
export const alphaUnit = (netuid: number) => `SN${netuid}`

/** A subnet by name, then number: "ORCA (SN2)". One without a name is "Subnet 2". */
export const subnetLabel = (netuid: number, name: string | undefined) =>
  !name || name === `Subnet ${netuid}` ? `Subnet ${netuid}` : `${name} (SN${netuid})`

/**
 * What a text the user signs calls a subnet's alpha: "ORCA (SN2)". The owner chose the ticker, so
 * the number always stands by it (W7, TK-1).
 */
export const signingUnit = (netuid: number, symbol: string | undefined) =>
  !symbol || symbol === alphaUnit(netuid) ? alphaUnit(netuid) : `${symbol} (SN${netuid})`

/**
 * Every price in the wallet: four decimals, or four digits below 1. A limit on a price says
 * which way it may be off: "up" for the most a buy pays, "down" for the least a sell takes.
 */
export const formatPrice = (
  p: { n: number; d: number } | null | undefined,
  round: "near" | "up" | "down" = "near"
) => {
  if (!p?.d) return "–"
  return formatFraction(BigInt(Math.round(p.n)), BigInt(Math.round(p.d)), round)
}

/**
 * A price in a text that is signed: "≈" where the fraction has more digits than are shown. With
 * `exact` those are twelve instead of four: a site can ask for 1/3, which never ends (W7, EX-1).
 */
export const showPrice = (
  p: { n: number; d: number },
  round: "near" | "up" | "down",
  exact = false
) => {
  const [n, d] = [BigInt(p.n), BigInt(p.d)]
  const { text, ends } = fraction(n, d, round, exact ? 12 : 4)
  return ends ? text : `≈ ${text}`
}

const formatFraction = (n: bigint, d: bigint, round: "near" | "up" | "down") =>
  fraction(n, d, round, 4).text

/** So many decimals, or as many digits below 1, and whether that is all of them. */
function fraction(n: bigint, d: bigint, round: "near" | "up" | "down", places: number) {
  let decimals = places
  const scaled = () => n * 10n ** BigInt(decimals)
  while (decimals < places + 14 && n > 0n && scaled() < 10n ** BigInt(places - 1) * d) decimals++
  const add = round === "up" ? d - 1n : round === "down" ? 0n : d / 2n
  const digits = ((scaled() + add) / d).toString().padStart(decimals + 1, "0")
  const whole = digits.slice(0, -decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  const rest = digits.slice(-decimals).replace(/0+$/, "")
  return { text: rest ? `${whole}.${rest}` : whole, ends: scaled() % d === 0n }
}

/** A market price, as siltapp shows it: 4 significant digits, so 1,716 · 2.100 · 0.5634 · 0.0₅1235. */
export const formatPriceValue = (price: number) => priceNumber(price)

/**
 * A price in the order book, and the one a click there puts in the order: every digit, so the
 * order gets exactly the book's price (Lee: order books keep full precision; W7). Up to twelve
 * decimals; a fraction that never ends (1/3) keeps the four-decimal form.
 */
export const bookPrice = (p: { n: number; d: number }) => {
  const exact = fraction(BigInt(Math.round(p.n)), BigInt(Math.round(p.d)), "near", 12)
  return exact.ends ? exact.text : formatPrice(p)
}

/**
 * A market price read, not entered: 4 significant digits, as siltapp ("1 ORCA = 2.296 SILT").
 * Order entry, order books and signed texts use rateText and formatPrice, which keep every digit.
 */
export const marketRateText = (symbol: string, p: { n: number; d: number } | null | undefined) =>
  `1 ${symbol} = ${p?.d ? priceNumber(p.n / p.d) : "—"} SILT`

/** A price as an exchange rate: "1 ORCA = 2.109 SILT". */
export const rateText = (symbol: string, p: { n: number; d: number } | null | undefined) =>
  `1 ${symbol} = ${formatPrice(p)} SILT`
