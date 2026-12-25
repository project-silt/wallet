/**
 * The one number format of the wallet, the same as siltapp's (SILT-NUMBER-FORMAT.md, siltapp
 * portal-next/src/lib/format.ts at 5f38cc2; Lee, Dec 15):
 * - thousands separators always, a comma;
 * - decimals fixed within a column, zeros kept (7,200.00);
 * - K/M/B/T, upper case with 2 decimals, from 10,000 on, for aggregates only (market cap, volume,
 *   issued per day, circulating supply, stake totals); amounts a person holds, pays or acts on are
 *   written in full (only from a billion up do they shorten);
 * - token amounts are cut off toward zero (never more than the account has), order amounts round
 *   half up at 4 decimals, aggregates and prices round to nearest; no "< 0.0001" form;
 * - "—" when unknown, a known zero is 0.00.
 *
 * Texts a person signs keep their exact forms (units.ts showPrice, describe.ts): these are for
 * reading only.
 */

export const DASH = "—"
const DECIMALS = 9
const GRAIN = 10n ** 9n
const SUB = "₀₁₂₃₄₅₆₇₈₉"

type Grains = bigint | null | undefined
type Fraction = { n: number | bigint; d: number | bigint } | null | undefined

const group = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
const fixed = (v: number, dp: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })

/** `dp` decimals, or below that as many as the first digit needs, cut off: 0.004, not 0.00 (Lee). */
const fixedOrFirst = (v: number, dp: number) => {
  const a = Math.abs(v)
  if (a === 0 || a >= 10 ** -dp) return fixed(v, dp)
  const d = Math.min(12, -Math.floor(Math.log10(a)))
  return fixed(Math.trunc(v * 10 ** d) / 10 ** d, d)
}

/** 1.23B, 45.60M, 12.30K: the one way big numbers are shortened (2 decimals, upper case). */
export const abbrev = (t: number): string => {
  const a = Math.abs(t)
  return a >= 1e12
    ? `${(t / 1e12).toFixed(2)}T`
    : a >= 1e9
      ? `${(t / 1e9).toFixed(2)}B`
      : a >= 1e6
        ? `${(t / 1e6).toFixed(2)}M`
        : `${(t / 1e3).toFixed(2)}K`
}

/** Grains as tokens, in full: `dp` decimals kept (zeros too), the rest cut off toward zero. */
export const amountFull = (g: Grains, dp = 2, decimals = DECIMALS): string => {
  if (g === null || g === undefined) return DASH
  const unit = 10n ** BigInt(decimals)
  const neg = g < 0n
  const v = neg ? -g : g
  const all = (v % unit).toString().padStart(decimals, "0")
  // a non-zero amount never reads 0.00: as many decimals as its first digit needs (Lee, Dec 15)
  const first = v > 0n && v < unit && /^0*$/.test(all.slice(0, dp)) ? all.search(/[1-9]/) + 1 : dp
  const frac = all.slice(0, Math.max(dp, first)).padEnd(dp, "0")
  return `${neg ? "−" : ""}${group((v / unit).toString())}${frac ? `.${frac}` : ""}`
}

/**
 * A balance, holding, fee or reward: in full with `dp` fixed decimals (2 for balances, 4 for fees
 * and rewards), cut off toward zero. From a billion tokens up, shortened (1.23B).
 */
export const amount = (g: Grains, dp = 2, decimals = DECIMALS): string => {
  if (g === null || g === undefined) return DASH
  const abs = g < 0n ? -g : g
  const unit = 10n ** BigInt(decimals)
  if (abs >= 1_000_000_000n * unit) return (g < 0n ? "−" : "") + abbrevDown(abs, unit)
  return amountFull(g, dp, decimals)
}

/** 1.99B for 1,999,999,999.999: an amount shortened is cut off too, never rounded up (W7, F-2). */
const abbrevDown = (abs: bigint, unit: bigint) => {
  const [scale, suffix] = abs >= 10n ** 12n * unit ? [10n ** 12n, "T"] : [10n ** 9n, "B"]
  const hundredths = (abs * 100n) / (scale * unit)
  return `${group((hundredths / 100n).toString())}.${(hundredths % 100n).toString().padStart(2, "0")}${suffix}`
}

/** An order amount: rounded half up at 4 decimals, then written with 4. */
export const amount4 = (g: Grains): string =>
  g === null || g === undefined ? DASH : amount(((g + 50_000n) / 100_000n) * 100_000n, 4)

/** An aggregate (market cap, volume, issued per day, supply, stake totals) from grains. */
export const compact = (g: Grains, decimals = DECIMALS): string => {
  if (g === null || g === undefined) return DASH
  const t =
    decimals >= 3 ? Number(g / 10n ** BigInt(decimals - 3)) / 1000 : Number(g) / 10 ** decimals
  return compactNumber(t)
}

/** An aggregate already in tokens: 9,770.00 written out, 10.00K from 10,000 on. */
export const compactNumber = (t: number | null | undefined): string => {
  if (t === null || t === undefined || !Number.isFinite(t)) return DASH
  return Math.abs(t) >= 1e4 ? abbrev(t) : fixedOrFirst(t, 2)
}

/** A whole count or block number: 12,345. */
export const int = (n: number | bigint | null | undefined): string =>
  n === null || n === undefined ? DASH : group(n.toString())

const tiny = (v: number, sig: number) => {
  let zeros = -Math.floor(Math.log10(v)) - 1
  let digits = Math.round(v * 10 ** (zeros + sig))
    .toString()
    .padStart(sig, "0")
  // rounding carried into a new digit (0.000099999 → 10000): one zero fewer (W7, F-1)
  if (digits.length > sig) {
    zeros -= 1
    digits = `1${"0".repeat(sig - 1)}`
  }
  return `0.0${String(zeros)
    .split("")
    .map((c) => SUB[Number(c)])
    .join("")}${digits}`
}

/** A price as a number: 4 significant digits (1,144 · 2.278 · 0.05112); below 0.0001 as 0.0₇1234. */
export const priceNumber = (v: number | null | undefined, sig = 4): string => {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH
  if (v === 0) return "0"
  if (v > 0 && v < 1e-4) return tiny(v, sig)
  return fixed(v, Math.max(0, Math.min(9, sig - 1 - Math.floor(Math.log10(Math.abs(v))))))
}

/** A price as a fraction of SILT per token. */
export const price = (p: Fraction, sig = 4): string =>
  p && Number(p.d) ? priceNumber(Number(p.n) / Number(p.d), sig) : DASH

/**
 * Prices for one column: every row with the same decimals, enough for 4 significant digits on the
 * smallest normal price (0.051120 / 0.009770); tiny prices keep the 0.0₇1234 form.
 */
export const priceColumn = (values: (number | null | undefined)[], sig = 4) => {
  let dp = 2
  for (const v of values)
    if (v !== null && v !== undefined && v >= 1e-4)
      dp = Math.max(dp, Math.min(9, sig - 1 - Math.floor(Math.log10(v))))
  return (v: number | null | undefined) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return DASH
    return v > 0 && v < 1e-4 ? tiny(v, sig) : fixed(v, dp)
  }
}

/** A share, change, commission or take, from a fraction (0.0335 → 3.35%); `signed` adds + / −. */
export const percent = (x: number | null | undefined, signed = false): string => {
  if (x === null || x === undefined || !Number.isFinite(x)) return DASH
  const sign = signed ? (x > 0 ? "+" : x < 0 ? "−" : "") : x < 0 ? "−" : ""
  return `${sign}${fixedOrFirst(Math.abs(x * 100), 2)}%`
}

/** A daily yield from a daily fraction: "≈ 0.07% a day". */
export const daily = (perDay: number | null | undefined, suffix = " a day"): string =>
  perDay === null || perDay === undefined || !Number.isFinite(perDay)
    ? DASH
    : `≈ ${fixedOrFirst(perDay * 100, 2)}%${suffix}`

/** A chart axis: up to 2 decimals, shortened from 10,000 like compact. */
export const axisNumber = (v: number): string =>
  Math.abs(v) >= 1e4 ? abbrev(v) : v.toLocaleString("en-US", { maximumFractionDigits: 2 })

/** Plain number (not grains) of tokens as a balance: fixed decimals, cut off toward zero. */
export const amountNumber = (t: number | string | null | undefined, dp = 2): string => {
  if (t === null || t === undefined || t === "") return DASH
  const s = typeof t === "number" ? toPlain(t) : t
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s.trim())
  if (!m) return DASH
  const g =
    BigInt(m[2] || "0") * GRAIN + BigInt((m[3] ?? "").slice(0, DECIMALS).padEnd(DECIMALS, "0"))
  return amount(m[1] ? -g : g, dp)
}

const toPlain = (n: number) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 12 })
    : ""
