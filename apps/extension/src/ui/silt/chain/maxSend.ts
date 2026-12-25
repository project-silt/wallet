// SPDX-License-Identifier: GPL-3.0-or-later
// How much SILT an account can send and still pay the fee.
import type { SiltBalance } from "./reads"

/**
 * The most SILT a transfer_keep_alive can move: free SILT, less what is locked (frozen beyond
 * what is already reserved) or the minimum balance, whichever is larger, less the fee.
 */
export function maxSilt(b: SiltBalance, minimumBalance: bigint, fee: bigint): bigint {
  const locked = b.frozen > b.reserved ? b.frozen - b.reserved : 0n
  const keep = locked > minimumBalance ? locked : minimumBalance
  const max = b.free - keep - fee
  return max > 0n ? max : 0n
}
