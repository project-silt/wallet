// SPDX-License-Identifier: GPL-3.0-or-later
import { validatorYields } from "@ui/silt/chain/subnetFigures"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"

/**
 * What staking with each of a subnet's validators paid a day at its last payout, by hotkey
 * (subnetFigures.ts dailyYield). A payout comes every tempo, so once a minute is enough.
 */
export const useSubnetValidatorYields = (netuid?: number | null) =>
  useSiltQuery(
    ["subnetValidatorYields", netuid],
    ({ client }) => validatorYields(client, netuid as number),
    { enabled: typeof netuid === "number", refetchInterval: LIVE.slow }
  )
