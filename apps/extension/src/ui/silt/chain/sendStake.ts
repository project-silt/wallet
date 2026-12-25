// SPDX-License-Identifier: GPL-3.0-or-later
// Sending staked alpha (4.4.3, Lee): what can go, read as the chain checks it. A conviction lock
// is a floor across the account's whole stake on a subnet, so only what is above it is offered.
import type { SiltClient } from "./client"
import { toBig } from "./units"

/**
 * The account's stake on one subnet: all of it, the locked part, and what can leave. `available`
 * null: the chain left the subnet out, which it does when nothing there is locked.
 */
export type StakeAvailability = { total: bigint; locked: bigint; available: bigint | null }

/** A map from the runtime, as an object or as [key, value] pairs. */
const entries = (m: unknown): [unknown, unknown][] =>
  Array.isArray(m)
    ? (m as [unknown, unknown][])
    : m && typeof m === "object"
      ? Object.entries(m)
      : []

/** StakeInfoRuntimeApi.get_stake_availability_for_coldkeys, for one account and subnet. */
export function parseAvailability(
  raw: unknown,
  address: string,
  netuid: number
): StakeAvailability {
  const forAccount = entries(raw).find(([k]) => String(k) === address)?.[1]
  const row = entries(forAccount).find(([k]) => Number(k) === netuid)?.[1] as
    | Record<string, unknown>
    | undefined
  // left out: nothing on that subnet is locked (the runtime lists only locked subnets; seen on the
  // testnet Dec 20 for an account with 33,186 SN8 staked and no lock)
  if (!row) return { total: 0n, locked: 0n, available: null }
  return { total: toBig(row.total), locked: toBig(row.locked), available: toBig(row.available) }
}

export async function stakeAvailability(
  client: SiltClient,
  address: string,
  netuid: number
): Promise<StakeAvailability> {
  const raw = await client.runtimeApi<unknown>(
    "StakeInfoRuntimeApi",
    "get_stake_availability_for_coldkeys",
    [[address], [netuid]]
  )
  return parseAvailability(raw, address, netuid)
}

/** Whether the subnet's owner lets stake change hands (TransferDisallowed otherwise). */
export const stakeTransfersOn = async (client: SiltClient, netuid: number) =>
  (await client.storageOrDefault<boolean>("SubtensorModule", "TransferToggle", [netuid])) !== false

/**
 * The most of one position that can be sent: never more than the position holds
 * (NotEnoughStakeToWithdraw), nor more than is above the lock (StakeUnavailable).
 */
export function sendableStake(position: bigint, availability: StakeAvailability) {
  const { available } = availability
  if (available === null) return { max: position > 0n ? position : 0n, locked: 0n }
  const max = position < available ? position : available
  return { max: max > 0n ? max : 0n, locked: position - (max > 0n ? max : 0n) }
}
