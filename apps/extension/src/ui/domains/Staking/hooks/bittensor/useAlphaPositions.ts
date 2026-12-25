// SPDX-License-Identifier: GPL-3.0-or-later
import { alphaPositions } from "@ui/silt/chain/reads"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import { useAccounts } from "@ui/state/accounts"
import { useMemo } from "react"

/**
 * Free and staked alpha of the wallet's own accounts, or of one address. While loading or after a
 * failed read `data` can't be relied on: check `isLoading` and `isError` before saying "none".
 */
export const useAlphaPositions = (address?: string | null) => {
  const owned = useAccounts("owned")
  const addresses = useMemo(
    () => (address ? [address] : owned.map((a) => a.address).sort()),
    [address, owned]
  )

  return useSiltQuery(
    ["alphaPositions", addresses.join(",")],
    ({ client }) =>
      Promise.all(
        addresses.map(async (a) => ({ address: a, positions: await alphaPositions(client, a) }))
      ),
    { enabled: address !== null, refetchInterval: LIVE.own }
  )
}
