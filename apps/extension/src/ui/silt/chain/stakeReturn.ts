// SPDX-License-Identifier: GPL-3.0-or-later
// What staking earns a day, worked out and written exactly as siltapp's Stake page does, so the
// wallet and siltapp never disagree (Lee, Dec 18; W4, Dec 19: siltapp launch/mainnet-config-draft
// ef58f03, portal-next/src/pages/stake/Stake.tsx, portal-next/src/lib/format.ts formatDaily and
// amount, portal/lib/units.mjs yearlyRate). Only daily figures: no yearly rate is shown (Lee).
import { toBig } from "./units"

const GRAIN = 10n ** 9n
const BILLION = 1_000_000_000n * GRAIN

/** The staking reward of every block: 0.25 SILT (siltapp portal/data/v2.mjs PER_BLOCK). */
export const PER_BLOCK = 250_000_000n
/** Silt makes a block every 3 seconds (Timestamp.MinimumPeriod × 2). */
export const BLOCK_MS = 3_000

/** What the chain pays all stakers a day, in grains: about 7,200 SILT. */
export const rewardPerDay = (blockMs = BLOCK_MS): bigint =>
  PER_BLOCK * BigInt(Math.round(86_400_000 / (blockMs > 0 ? blockMs : BLOCK_MS)))

/** The daily reward over a year, after commission, spread over everything staked; null if none. */
export const yearlyRate = (daily: bigint, totalStaked: bigint, commission = 0): number | null =>
  totalStaked > 0n ? (Number(daily) * 365 * (1 - commission)) / Number(totalStaked) : null

export type NetworkValidator = {
  stash: string
  /** 0–1 */
  commission: number
  /** elected this daily reward round */
  active: boolean
  /** the stake behind it this round (its exposure) */
  backing: bigint
}

/** All SILT staked behind the validators elected this round. */
export const totalStaked = (validators: NetworkValidator[]) =>
  validators.filter((v) => v.active).reduce((s, v) => s + v.backing, 0n)

/** The commission of the elected validators, weighted by the stake behind each (not a plain mean). */
export function averageCommission(validators: NetworkValidator[]): number {
  const act = validators.filter((v) => v.active && v.backing > 0n)
  const total = act.reduce((s, v) => s + v.backing, 0n)
  return total > 0n
    ? act.reduce((s, v) => s + v.commission * Number(v.backing), 0) / Number(total)
    : 0
}

/** The commission of the validators chosen, a plain mean; the network's average if none is known. */
export function chosenCommission(validators: NetworkValidator[], chosen: string[]): number {
  const picks = chosen
    .map((s) => validators.find((v) => v.stash === s))
    .filter((v): v is NetworkValidator => !!v)
  return picks.length
    ? picks.reduce((x, v) => x + v.commission, 0) / picks.length
    : averageCommission(validators)
}

export type AmountReturn = {
  /** grains a day */
  perDay: bigint
  /** a share of the amount, a day (0.0684 = 6.84%) */
  pct: number
  yearly: number
}

/**
 * What an amount staked now would earn a day: the daily reward × its share of the pool, which it
 * joins, after commission. Null with no amount or no reward.
 */
export function amountReturn(
  daily: bigint,
  staked: bigint,
  value: bigint,
  commission: number
): AmountReturn | null {
  if (!(value > 0n) || !(daily > 0n)) return null
  const perDay =
    ((Number(daily) * Number(value)) / (Number(staked) + Number(value))) * (1 - commission)
  const pct = perDay / Number(value)
  return { perDay: BigInt(Math.round(perDay)), pct, yearly: pct * 365 }
}

/**
 * What SILT already staked earns a day: the same share of the daily reward, but it is in the pool
 * already, so it isn't added to it again. When the pool holds less than it (staked since the round
 * began), it counts as the pool.
 */
export function heldReturn(
  daily: bigint,
  staked: bigint,
  held: bigint,
  commission: number
): AmountReturn | null {
  if (!(held > 0n) || !(daily > 0n)) return null
  const pool = staked > held ? staked : held
  const perDay = ((Number(daily) * Number(held)) / Number(pool)) * (1 - commission)
  const pct = perDay / Number(held)
  return { perDay: BigInt(Math.round(perDay)), pct, yearly: pct * 365 }
}

/** Several holdings together: their daily return over their total, so weighted by size. */
export function combined(parts: { amount: bigint; perDay: number }[]): {
  perDay: bigint
  pct: number
} | null {
  const amount = parts.reduce((s, p) => s + p.amount, 0n)
  if (!(amount > 0n)) return null
  const perDay = parts.reduce((s, p) => s + p.perDay, 0)
  return { perDay: BigInt(Math.round(perDay)), pct: perDay / Number(amount) }
}

// ---- writing it, as siltapp ----

/** Above 1% a day the figure gets a ⓘ saying why (siltapp HIGH_DAILY). */
export const HIGH_DAILY = 1
export const HIGH_DAILY_TIP =
  "High because little is staked with this validator. It falls as more people stake."
export const isHighDaily = (yearly: number | null | undefined) =>
  yearly !== null &&
  yearly !== undefined &&
  Number.isFinite(yearly) &&
  (yearly / 365) * 100 > HIGH_DAILY

/**
 * A yearly fraction as a daily return: "≈ 6.84% a day". 2 decimals; below 0.01% the decimals go on
 * up to the first significant digit, cut off (0.0049 → 0.004). "—" when unknown.
 */
export const formatDaily = (yearly: number | null | undefined, suffix = " a day") => {
  if (yearly === null || yearly === undefined || !Number.isFinite(yearly)) return "—"
  const p = (yearly / 365) * 100
  let dp = 2
  if (p > 0 && p < 0.01) dp = Math.min(9, -Math.floor(Math.log10(p)))
  const cut = Math.floor(p * 10 ** dp + 1e-9) / 10 ** dp
  return `≈ ${(p > 0 && p < 0.01 ? cut : p).toLocaleString("en-US", {
    maximumFractionDigits: dp,
    minimumFractionDigits: dp,
  })}%${suffix}`
}

/** The same from a daily fraction (0.0684 → "≈ 6.84% a day"). */
export const formatDailyPct = (pct: number | null | undefined, suffix = " a day") =>
  formatDaily(pct === null || pct === undefined ? pct : pct * 365, suffix)

const groupWhole = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")

/** siltapp units.mjs formatAmount: `dp` decimals at most, cut off, trailing zeros down to `min`. */
const formatAmount = (g: bigint, dp: number, min: number) => {
  const neg = g < 0n
  const v = neg ? -g : g
  let frac = (v % GRAIN).toString().padStart(9, "0").slice(0, dp).replace(/0+$/, "")
  if (frac.length < min) frac = frac.padEnd(min, "0")
  return `${neg ? "−" : ""}${groupWhole((v / GRAIN).toString())}${frac ? `.${frac}` : ""}`
}

/**
 * siltapp format.ts amount(): cut off, never rounded up; a small amount never reads 0.00 (decimals
 * go on to its first digit); from a billion tokens up, 1.99B.
 */
export const siltappAmount = (g: bigint, dp: number, min = dp): string => {
  const abs = g < 0n ? -g : g
  if (abs >= BILLION) {
    const tokens = abs / GRAIN
    const unit = tokens >= 10n ** 12n ? 10n ** 12n : 10n ** 9n
    const c = (tokens * 100n) / unit
    return `${g < 0n ? "−" : ""}${c / 100n}.${String(c % 100n).padStart(2, "0")}${unit === 10n ** 12n ? "T" : "B"}`
  }
  const shown = formatAmount(g, dp, min)
  if (g === 0n || /[1-9]/.test(shown)) return shown
  const lead = 9 - abs.toString().length + 1
  return formatAmount(g, lead, lead)
}

/** An amount a day: 4 decimals under 1 token, 2 from 1 on (siltapp Stake.tsx). */
export const formatPerDay = (perDay: bigint) => siltappAmount(perDay, perDay < GRAIN ? 4 : 2, 2)

/** The SILT staked, in the "Rewards go to" line: 4 decimals, grouped, cut off (siltapp a4). */
export const formatStaked = (g: bigint) => siltappAmount(g, 4, 4)

export const RETURN_LABEL = "Return now"
export const RETURN_NOTE = "Falls as more SILT is staked."
/** siltapp Stake.tsx tip + RATE_NOTE (544d8bf, worded to pass both apps' wording rules). */
export const RETURN_TIP =
  "A simple daily rate from today’s numbers: SILT paid to stakers per day ÷ SILT staked, after average commission. It changes as stake changes; it isn’t a promise. High right now because Silt pays a fixed ~7,200 SILT a day to stakers while little SILT is staked, the way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked."
export const ENTER_AMOUNT = "Enter an amount to see what it could earn each day."
export const perDayLine = (perDay: bigint, symbol = "SILT") =>
  `≈ ${formatPerDay(perDay)} ${symbol} a day now`
export const AFTER_COMMISSION = ", after validator commission · falls as more SILT is staked"

/** A holding's daily return: "≈ 0.13% a day · ≈ 1.2345 SILT a day". */
export const holdingLine = (r: { pct: number; perDay: bigint }, symbol: string) =>
  `${formatDailyPct(r.pct)} · ≈ ${formatPerDay(r.perDay)} ${symbol} a day`

/** The tip by a holding's daily return. */
export const HOLDING_TIP =
  "Worked out from the last payout and today’s stake, after the validator’s commission or take. It changes as stake changes; it isn’t a promise."

export const REWARDS_CHOICE_NOTE =
  "This choice covers all the SILT this account stakes. To do both, stake from two accounts and pick one choice on each."
export const rewardsChangeNote = (staked: bigint) =>
  `This changes where rewards go for all ${formatStaked(staked)} SILT staked from this account.`

// ---- reading it ----

const PERBILL = 1_000_000_000

type Reader = {
  storage<T>(pallet: string, item: string, params?: unknown[]): Promise<T | null>
  storageMap<T>(pallet: string, item: string, params?: unknown[]): Promise<[unknown, T][]>
  runtime(): Promise<{ constant(pallet: string, name: string): unknown }>
}

const keyOf = (k: unknown) => (Array.isArray(k) ? k[0] : k)

export type StakeNetwork = {
  rewardPerDay: bigint
  totalStaked: bigint
  averageCommission: number
  validators: NetworkValidator[]
}

/**
 * The network's staking numbers, read as siltapp reads them: every validator candidate, elected
 * when it has an exposure this round, backed by that exposure's total.
 */
export async function stakeNetwork(client: Reader): Promise<StakeNetwork> {
  const [active, candidates, rt] = await Promise.all([
    client.storage<{ index: unknown }>("Staking", "ActiveEra"),
    client.storageMap<{ commission: unknown }>("Staking", "Validators"),
    client.runtime(),
  ])
  const era = Number(active?.index ?? 0)
  const overviews = await Promise.all(
    candidates.map(([k]) =>
      client.storage<{ total: unknown }>("Staking", "ErasStakersOverview", [era, String(keyOf(k))])
    )
  )
  const validators = candidates.map(([k, prefs], i) => ({
    stash: String(keyOf(k)),
    commission: Number(toBig(prefs.commission)) / PERBILL,
    active: !!overviews[i],
    backing: overviews[i] ? toBig(overviews[i]?.total) : 0n,
  }))
  let blockMs = BLOCK_MS
  try {
    const period = Number(toBig(rt.constant("Timestamp", "MinimumPeriod") as never))
    if (period > 0) blockMs = period * 2
  } catch {
    // an older runtime without it: 3 seconds
  }
  return {
    rewardPerDay: rewardPerDay(blockMs),
    totalStaked: totalStaked(validators),
    averageCommission: averageCommission(validators),
    validators,
  }
}
