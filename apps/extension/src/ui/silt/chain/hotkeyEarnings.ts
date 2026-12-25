// SPDX-License-Identifier: GPL-3.0-or-later
// What a hotkey earns on a subnet (4.4.3, Subnet tools → Hotkeys): its role, its share of the
// last payout, and a per-day estimate. Reads only, from SubtensorModule storage.
import { amount } from "../format"
import type { SiltClient } from "./client"
import { lastPrice, type Price } from "./reads"
import { BLOCKS_PER_DAY } from "./subnetFigures"
import { perU16 } from "./subnetTools"
import { alphaUnit, toBig } from "./units"

export type HotkeyEarnings = {
  netuid: number
  uid: number
  /** a validator permit makes it a validator; without one it is a miner */
  role: "validator" | "miner"
  /** its share of the subnet's miner incentive at the last payout, as a fraction */
  incentive: number
  /** its share of the subnet's validator dividends at the last payout, as a fraction */
  dividends: number
  /** subnet tokens it got at the last payout (Emission), in grains */
  perEpoch: bigint
  /** blocks between payouts */
  tempo: number
  /** the last payout repeated for a day, in grains of the subnet token */
  perDay: bigint
  /** that day's tokens at the last trade's price, in SILT grains; null if it never traded */
  perDaySilt: bigint | null
  /** all the subnet tokens staked on the hotkey now (TotalHotkeyAlpha), in grains */
  staked: bigint
  /** the block of the subnet's last payout; 0 if it hasn't paid out yet */
  lastPayout: number
  best: number
}

/**
 * A payout's tokens repeated for a day: 28,800 blocks a day, one payout every `tempo` blocks, as
 * the daily yields elsewhere in the wallet (subnetFigures.ts dailyYield).
 */
export const perDayFrom = (perEpoch: bigint, tempo: number) =>
  tempo > 0 ? (perEpoch * BLOCKS_PER_DAY) / BigInt(tempo) : 0n

/** Subnet-token grains at a price of n/d SILT per token, rounded down. */
export const siltValue = (grains: bigint, price: Price | null | undefined): bigint | null =>
  price?.d ? (grains * BigInt(price.n)) / BigInt(price.d) : null

const num = (v: unknown) => Number(toBig(v))

/** A hotkey's earnings on one subnet; undefined if it has no UID there. */
export async function hotkeyEarnings(
  client: SiltClient,
  netuid: number,
  hotkey: string
): Promise<HotkeyEarnings | undefined> {
  const uidRaw = await client.storage("SubtensorModule", "Uids", [netuid, hotkey])
  if (uidRaw === null) return undefined
  const uid = num(uidRaw)
  const S = <T = unknown>(item: string, params: unknown[]) =>
    client.storageOrDefault<T>("SubtensorModule", item, params)
  // mechanism 0's storage index is the netuid itself
  const [permits, incentives, dividends, emissions, tempo, last, staked, best, price] =
    await Promise.all([
      S<unknown[]>("ValidatorPermit", [netuid]),
      S<unknown[]>("Incentive", [netuid]),
      S<unknown[]>("Dividends", [netuid]),
      S<unknown[]>("Emission", [netuid]),
      S("Tempo", [netuid]),
      S("LastMechansimStepBlock", [netuid]),
      S("TotalHotkeyAlpha", [hotkey, netuid]),
      client.bestNumber(),
      lastPrice(client, netuid).catch(() => null),
    ])
  const perEpoch = toBig(emissions?.[uid] ?? 0)
  const t = num(tempo ?? 0)
  const perDay = perDayFrom(perEpoch, t)
  return {
    netuid,
    uid,
    role: permits?.[uid] === true ? "validator" : "miner",
    incentive: perU16(incentives?.[uid] ?? 0),
    dividends: perU16(dividends?.[uid] ?? 0),
    perEpoch,
    tempo: t,
    perDay,
    perDaySilt: siltValue(perDay, price),
    staked: toBig(staked ?? 0),
    lastPayout: num(last ?? 0),
    best,
  }
}

/** "Earning about 12.5000 SN8 a day as a miner." in plain words. */
export function earningText(e: Pick<HotkeyEarnings, "netuid" | "role" | "perDay">): string {
  const as = e.role === "validator" ? "a validator" : "a miner"
  if (e.perDay <= 0n) return `Registered as ${as}. The last payout gave it nothing.`
  return `Earning about ${amount(e.perDay, 4)} ${alphaUnit(e.netuid)} a day as ${as}.`
}
