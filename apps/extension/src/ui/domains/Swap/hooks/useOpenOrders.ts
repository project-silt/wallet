// SPDX-License-Identifier: GPL-3.0-or-later

import { useQueries } from "@tanstack/react-query"
import { offersOf } from "@ui/silt/chain/reads"
import { useClient } from "@ui/silt/hooks"
import { LIVE } from "@ui/silt/live"
import { useAccounts } from "@ui/state/accounts"
import { useMemo } from "react"

/** The open orders of one account or, before one is chosen, of all the user's accounts. */
export const useOpenOrders = (address: string | null) => {
  const { data: client } = useClient()
  const accounts = useAccounts("owned")
  const addresses = useMemo(
    () => (address ? [address] : accounts.map((a) => a.address)),
    [address, accounts]
  )

  return useQueries({
    // the same entries as useOffers
    queries: addresses.map((a) => ({
      queryKey: ["offers", client?.endpoint, a],
      enabled: !!client,
      queryFn: () => offersOf(client!, a),
      refetchInterval: LIVE.own,
    })),
    combine: (results) => ({
      /** undefined until every account was read: "none" is never said too early */
      data: results.some((r) => !r.data)
        ? undefined
        : results.flatMap((r, i) => (r.data ?? []).map((o) => ({ ...o, address: addresses[i] }))),
      error: results.find((r) => r.error)?.error,
    }),
  })
}
