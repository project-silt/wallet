// SPDX-License-Identifier: GPL-3.0-or-later
// What the chain does with the rest of a position when part of it is unstaked or sold straight
// from stake (both end in do_unstake_alpha, which calls clear_small_nomination_if_required).
import type { SiltClient } from "@ui/silt/chain/client"
import { alphaPositions } from "@ui/silt/chain/reads"
import { showAmount, toBig } from "@ui/silt/chain/units"

export type Unstaking = {
  /** the account whose stake it is */
  address: string
  hotkey: string
  netuid: number
  /** alpha taken out of the stake, in grains */
  amount: bigint
}

/** What would be moved to free alpha, and the least that may stay staked, in grains. */
export type LeftoverStake = { leftover: bigint; minimum: bigint }

/**
 * The least alpha someone else's hotkey may hold for an account, in grains. The chain stores it
 * as millionths of the minimum stake (get_nominator_min_required_stake), not as an amount.
 */
export const minimumNomination = (minStake: bigint, factor: bigint) =>
  (minStake * factor) / 1_000_000n

/** The rest of a position that is too small to stay, if there is one. */
export const smallLeftover = (
  staked: bigint,
  amount: bigint,
  minimum: bigint
): LeftoverStake | undefined => {
  const leftover = staked - amount
  return leftover > 0n && leftover < minimum ? { leftover, minimum } : undefined
}

/**
 * Reads it from the chain now. Undefined: everything left stays staked, or nothing is left.
 * Throws when it can't be read: say so on the review (LEFTOVER_UNREAD), never leave it out.
 */
export async function readLeftoverStake(
  client: SiltClient,
  { address, hotkey, netuid, amount }: Unstaking
): Promise<LeftoverStake | undefined> {
  const [factor, minStake] = await Promise.all([
    client.storageOrDefault("SubtensorModule", "NominatorMinRequiredStake"),
    client.constant("SubtensorModule", "InitialMinStake"),
  ])
  const millionths = toBig(factor)
  if (millionths === 0n) return undefined
  const minimum = minimumNomination(toBig(minStake), millionths)

  const [positions, owner] = await Promise.all([
    alphaPositions(client, address),
    client.storage<string>("SubtensorModule", "Owner", [hotkey]),
  ])
  // an account's own hotkey may hold any amount for it
  if (owner === address) return undefined
  const staked = positions
    .find((p) => p.netuid === netuid)
    ?.staked.find((s) => s.hotkey === hotkey)?.amount
  if (staked === undefined) throw new Error("The stake wasn't found")
  return smallLeftover(staked, amount, minimum)
}

export const leftoverText = ({ leftover, minimum }: LeftoverStake, symbol: string) => {
  const left = `${showAmount(leftover)} ${symbol}`
  return `This leaves ${left}, below the network's minimum of ${showAmount(minimum, "up")} ${symbol}. The chain will move that ${left} to your unstaked balance, where it earns nothing.`
}

export const LEFTOVER_UNREAD =
  "The wallet couldn't read whether what this leaves is below the network's minimum. If it is, the chain will move it to your unstaked balance, where it earns nothing."
