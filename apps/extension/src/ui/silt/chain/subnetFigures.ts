// SPDX-License-Identifier: GPL-3.0-or-later
// A subnet's figures on its trading page, worked out as siltapp.io does, so both show the same
// numbers (siltapp portal/data/v2.mjs subnetInfo, portal/lib/units.mjs siltFor).
import { daily } from "../format"
import type { SiltClient } from "./client"
import type { Price } from "./reads"
import { toBig } from "./units"

/** A block every 3 seconds. */
export const BLOCKS_PER_DAY = 28_800n

/**
 * Subnet tokens in circulation, in grains: every token the subnet has issued
 * (SubtensorModule.SubnetAlphaOut) less those burned (AlphaAssets.AlphaBurned). Nobody holds a
 * burned token, so it isn't counted (siltapp W7 BA-1).
 */
export const circulatingSupply = (issued: bigint, burned: bigint) =>
  issued > burned ? issued - burned : 0n

/**
 * Market cap in SILT grains: the tokens in circulation at the last trade's price, rounded down,
 * as siltapp's siltFor. None for a subnet that never traded.
 */
export const marketCap = (supply: bigint, price: Price | null | undefined): bigint | null =>
  price?.d ? (supply * BigInt(price.n)) / BigInt(price.d) : null

/** Tokens a subnet issues a day, in grains, from what it issues a block (SubnetAlphaOutEmission). */
export const issuedPerDay = (perBlock: bigint) => perBlock * BLOCKS_PER_DAY

export type ValidatorPayout = {
  /**
   * What the stakers of this validator got at the subnet's last payout, after the validator's
   * take (SubtensorModule.AlphaDividendsPerSubnet), in grains
   */
  dividends: bigint
  /** the validator's stake just after that payout (TotalHotkeyAlphaLastEpoch), if known */
  stakeAfter: bigint | null
  /** its stake now (TotalHotkeyAlpha), when the one after the payout isn't known */
  stakeNow: bigint
}

/**
 * What staking a subnet token with a validator pays a day, as a share of the stake (0.012 = 1.2%).
 *
 * At each payout (every `tempo` blocks) the chain adds the validator's dividends, less its take,
 * to the stake behind it: every staker's share grows by the same fraction. So one payout pays
 *   dividends ÷ (stake after the payout − dividends)
 * and a day has 28,800 ÷ tempo payouts:
 *   daily = dividends ÷ stake before × 28,800 ÷ tempo
 * No compounding, as SILT staking's yearly rate. It is paid in the subnet's token, and it is
 * the last payout repeated: the next one can be larger or smaller.
 *
 * Undefined when the last payout gave this validator's stakers nothing, or nothing is staked.
 */
export function dailyYield(p: ValidatorPayout, tempo: number): number | undefined {
  if (p.dividends <= 0n || !(tempo > 0)) return undefined
  const before =
    p.stakeAfter !== null && p.stakeAfter > p.dividends ? p.stakeAfter - p.dividends : p.stakeNow
  if (before <= 0n) return undefined
  return (Number(p.dividends) / Number(before)) * (Number(BLOCKS_PER_DAY) / tempo)
}

/** Above 1% a day the figure gets a note, on that row only (Lee, Dec 15; siltapp the same). */
export const HIGH_DAILY_YIELD = 0.01
export const HIGH_YIELD_NOTE =
  "High because little is staked with this validator. It falls as more people stake."
export const isHighYield = (rate: number) => rate > HIGH_DAILY_YIELD

/** A daily fraction as siltapp writes it: 0.0123 → "≈ 1.23% a day" (SILT-NUMBER-FORMAT.md). */
export const formatDailyYield = (rate: number) => daily(rate)

const lastOf = (k: unknown) => (Array.isArray(k) ? k[k.length - 1] : k)

/** Each validator's daily yield on a subnet, by hotkey; only those its last payout paid. */
export async function validatorYields(
  client: SiltClient,
  netuid: number
): Promise<Record<string, number>> {
  const [paid, tempo] = await Promise.all([
    client.storageMap<unknown>("SubtensorModule", "AlphaDividendsPerSubnet", [netuid]),
    client.storageOrDefault<unknown>("SubtensorModule", "Tempo", [netuid]),
  ])
  const rows = paid
    .map(([k, v]) => ({ hotkey: String(lastOf(k)), dividends: toBig(v) }))
    .filter((r) => r.dividends > 0n)
  const stakes = await Promise.all(
    rows.map(({ hotkey }) =>
      Promise.all([
        client.storage<unknown>("SubtensorModule", "TotalHotkeyAlphaLastEpoch", [hotkey, netuid]),
        client.storage<unknown>("SubtensorModule", "TotalHotkeyAlpha", [hotkey, netuid]),
      ])
    )
  )
  return Object.fromEntries(
    rows.flatMap(({ hotkey, dividends }, i) => {
      const [after, now] = stakes[i]
      const rate = dailyYield(
        { dividends, stakeAfter: after == null ? null : toBig(after), stakeNow: toBig(now ?? 0) },
        Number(tempo ?? 0)
      )
      return rate === undefined ? [] : [[hotkey, rate]]
    })
  )
}

/**
 * The subnet's page on the network's explorer (siltapp.io, testnet.siltapp.io): its neurons,
 * emission split, settings and holders. Siltapp's route is "#subnets/<netuid>".
 */
export const subnetPageUrl = (explorer: string, netuid: number) =>
  `${explorer.replace(/\/+$/, "")}/#subnets/${netuid}`
