import { isAddressEqual } from "@talismn/crypto"
import { useIndexer, useNetwork } from "@ui/silt/hooks"
import { useAccounts } from "@ui/state/accounts"
import { useMemo } from "react"

import type { SubnetTrade } from "../../shared/types"

/** The most the indexer lists. Own trades are looked for among these. */
export const SEARCHED_TRADES = 500

export type SubnetTransaction = SubnetTrade & {
  id: string
  /** whose trade the row is about */
  account: string
  /** what that account did */
  isBuy: boolean
}

export const useSubnetTransactions = (netuid: number, ownedOnly: boolean, limit = 20) => {
  const network = useNetwork()
  const accounts = useAccounts("owned")
  const { data, isLoading, isError } = useIndexer<SubnetTrade[]>(
    `trades/${netuid}?limit=${ownedOnly ? SEARCHED_TRADES : limit}`
  )

  const transactions = useMemo(() => {
    const isOwned = (address: string) => accounts.some((a) => isAddressEqual(a.address, address))
    return (data ?? [])
      .flatMap((trade, i): SubnetTransaction[] => {
        const taker = { account: trade.taker, isBuy: trade.side === "Buy" }
        const maker = { account: trade.maker, isBuy: trade.side !== "Buy" }
        const sides = ownedOnly ? [taker, maker].filter((s) => isOwned(s.account)) : [taker]
        return sides.map((side) => ({
          ...trade,
          ...side,
          id: `${trade.block}:${i}:${side.account}:${side.isBuy}`,
        }))
      })
      .slice(0, limit)
  }, [accounts, data, limit, ownedOnly])

  return {
    data: transactions,
    isLoading: !network || isLoading,
    isError: isError || (!!network && !network.indexer),
  }
}
