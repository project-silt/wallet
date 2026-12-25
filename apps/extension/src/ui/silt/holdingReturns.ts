// SPDX-License-Identifier: GPL-3.0-or-later
// What each staked holding earns a day, for the balances screens (Lee, Dec 18): SILT with the
// Staking form's sum (stakeReturn.ts), a subnet token with its validator's daily yield from the
// last payout, after take (subnetFigures.ts dailyYield). Pure: the reads are in
// useHoldingReturns.ts.
import { type AmountReturn, combined, heldReturn, type StakeNetwork } from "./chain/stakeReturn"

/** One staked holding on screen: SILT of an account, or alpha behind one validator. */
export type HeldStake = {
  /** the balance it belongs to */
  key: string
  address: string
  amount: bigint
  /** alpha: the subnet and the validator's hotkey */
  netuid?: number
  hotkey?: string
}

/** The parts of a Talisman balance list this needs. */
export type BalanceLike = {
  id: string
  address: string
  tokenId: string
  reserves: { label: string; amount: { planck: bigint } }[]
}

/** The staked holdings among some balances: their reserved part labelled "staked" (balances.ts). */
export function heldStakes(balances: Iterable<BalanceLike>): HeldStake[] {
  const out: HeldStake[] = []
  for (const b of balances) {
    const amount = b.reserves
      .filter((r) => r.label === "staked")
      .reduce((s, r) => s + BigInt(r.amount.planck), 0n)
    if (amount <= 0n) continue
    const [, type, netuid, hotkey] = b.tokenId.split(":")
    if (type === "substrate-dtao")
      out.push({ key: b.id, address: b.address, amount, netuid: Number(netuid), hotkey })
    else if (type === "substrate-native") out.push({ key: b.id, address: b.address, amount })
  }
  return out
}

export type ReturnsRead = {
  /** SILT: per account, what its active stake earns a day */
  silt: Record<string, { active: string; perDay: number } | null>
  /** alpha: each subnet's daily yield by validator hotkey (only those its last payout paid) */
  yields: Record<number, Record<string, number>>
}

export type HoldingReturn = { pct: number; perDay: bigint }

/** SILT an account stakes, behind the validators it chose: what it earns a day. */
export function siltHeldReturn(
  network: StakeNetwork,
  active: bigint,
  targets: string[]
): AmountReturn | null {
  const chosen = targets
    .map((s) => network.validators.find((v) => v.stash === s))
    .filter((v) => !!v)
  // none of them elected this round: it earns nothing until one is
  if (chosen.length && chosen.every((v) => !v.active))
    return active > 0n ? { perDay: 0n, pct: 0, yearly: 0 } : null
  const elected = chosen.filter((v) => v.active)
  const commission = elected.length
    ? elected.reduce((x, v) => x + v.commission, 0) / elected.length
    : network.averageCommission
  return heldReturn(network.rewardPerDay, network.totalStaked, active, commission)
}

/** Each holding's daily return, and all of them together; undefined until it is known. */
export function holdingReturns(
  held: HeldStake[],
  read: ReturnsRead | undefined
): { byKey: Map<string, HoldingReturn>; total: HoldingReturn | null } | undefined {
  if (!read) return undefined
  const byKey = new Map<string, HoldingReturn>()
  const parts: { amount: bigint; perDay: number }[] = []
  for (const h of held) {
    let part: { amount: bigint; perDay: number } | null = null
    if (h.netuid === undefined) {
      const s = read.silt[h.address]
      if (s && BigInt(s.active) > 0n) part = { amount: BigInt(s.active), perDay: s.perDay }
    } else {
      const yields = read.yields[h.netuid]
      // a validator its subnet's last payout paid nothing earns nothing at that rate
      if (yields && h.hotkey)
        part = { amount: h.amount, perDay: (yields[h.hotkey] ?? 0) * Number(h.amount) }
    }
    if (!part) continue
    parts.push(part)
    const one = combined([part])
    if (one) byKey.set(h.key, one)
  }
  return { byKey, total: combined(parts) }
}
